import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore, allocateDocumentNumbers, reserveDocumentNumbers, formatDoc } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { deriveInvoiceStatus, normalizeTaxMode } from '@/lib/billing';
import { messageAboutBill, messageWelcome } from '@/lib/messages/send';
import { backfillPatch, customerDraft, findCustomerByPhone, phoneKey } from '@/lib/customers/duplicates';
import { isDndNumber } from '@/lib/customers/dnd';
import { shapeInvoice } from '@/lib/invoices/shape';
import { computePricing, type PricingLine } from '@/lib/pricing';
import { tidyWearing, wearingSchema } from '@/lib/prescriptions/wearing';
import { needsLabJob, tracksInventory, allowsNegativeStock } from '@/lib/products/product-type';
import { branchTag, requestBranch } from '@/lib/branches';
import { movementDoc, powerChange, powerShortage, stockAt, stockPatch } from '@/lib/inventory/stock';
import { cleanPowers, hasPowerStock, powerLabel, powersFromRx, powerTotal, type PowerQty } from '@/lib/inventory/powers';
import { chooseUnits, findUnits, moveUnit, usesUnits, type StockUnit } from '@/lib/inventory/units';
import { powerSnapshot, type RxPowerSnapshot } from '@/lib/prescriptions/power';
import { canUsePoints, loyaltyRules, pointsFor, rateOf } from '@/lib/offers/loyalty';
import { offerKind } from '@/types/offer';
import { canChangeLineGst } from '@/lib/settings/shop';
import type { Patch } from '@sanity/client';

const idString = z.union([z.string(), z.number()]).transform(v => String(v));

const checkoutSchema = z.object({
  customerId: idString.nullish(),
  // Walk-in flow: details typed on the POS screen instead of an id. The
  // customer that owns the mobile number is reused, or a new one is created.
  customer: z.object({
    fullName: z.string().min(2),
    phone: z.string().min(6),
    email: z.string().nullish(),
    gender: z.string().nullish(),
    dateOfBirth: z.string().nullish(),
    age: z.union([z.string(), z.number()]).nullish(),
  }).nullish(),
  idempotencyKey: z.string().min(4).optional(),
  /** Direct bills: a bill number typed by staff (must be unused) instead of the next INV number. */
  invoiceNumber: z.string().trim().max(40).nullish(),
  /** Direct bills: the sale date and time, for back-dated or externally numbered bills. */
  invoiceDate: z.string().nullish(),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  discountAmount: z.coerce.number().min(0).optional(),
  roundToRupee: z.boolean().optional(),
  /** GST on top of prices, inside them, or none; defaults to the shop setting. */
  taxMode: z.enum(['EXCLUSIVE', 'INCLUSIVE', 'NONE']).nullish(),
  offerId: idString.nullish(),
  deliveryDate: z.string().nullish(),
  salespersonId: idString.nullish(),
  prescriptionId: idString.nullish(),
  loyaltyPointsRedeemed: z.coerce.number().int().min(0).optional(),
  notes: z.string().max(2000).nullish(),
  items: z.array(z.object({
    productId: idString.pipe(z.string().min(1)),
    quantity: z.coerce.number().int().positive().max(9999),
    discountPercent: z.coerce.number().min(0).max(100).optional(),
    /** Flat discount on the line, in paise. */
    discountAmount: z.coerce.number().min(0).optional(),
    /** Prescription the lens on this line is made to, and for which eye(s). */
    prescriptionId: idString.nullish(),
    eyes: z.array(z.enum(['R', 'L'])).optional(),
    /** Frame fitting measurements for the lab. */
    wearing: wearingSchema.nullish(),
    /** Given free with the order (case, cloth, solution): billed at zero. */
    nonChargeable: z.boolean().optional(),
    /** GST % for this line when it is not the product's; see the "who can change GST while billing" setting. */
    gstPercent: z.number().min(0).max(100).optional(),
    /** Contact lenses sold by the box or the single piece. */
    saleUnit: z.enum(['BOX', 'PIECE']).optional(),
    /** Powers taken from stock, for lenses stocked by power and sold without a prescription. */
    powers: z.record(z.string(), z.number()).optional(),
    /** Barcodes scanned, for products with one barcode per piece. */
    unitBarcodes: z.array(z.string()).max(9999).optional(),
  })).min(1, 'An invoice must contain at least one item'),
  cartDiscount: z.object({
    type: z.enum(['PERCENT', 'AMOUNT']),
    value: z.coerce.number().min(0),
  }).nullish(),
  couponCode: z.string().nullish(),
  combos: z.array(z.object({
    offerId: z.string().min(1),
    productIdA: z.string().min(1),
    productIdB: z.string().min(1),
  })).optional(),
  /** Book an order now and give it a bill number when the sale is confirmed; needs the order stage setting. */
  asOrder: z.boolean().optional(),
  payments: z.array(z.object({
    method: z.enum(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'CHEQUE']),
    amount: z.coerce.number().int().min(0),
    reference: z.string().nullish(),
    notes: z.string().nullish(),
  })).default([]),
});

const bad = (message: string, status = 400, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ success: false, message, ...extra }, { status });

/** Ids may be stored bare or with their type prefix; compare them loosely. */
const idKey = (v: unknown) => String(v ?? '').replace(/^[a-z]+\./i, '');
const sameId = (a: unknown, b: unknown) => !!a && !!b && idKey(a) === idKey(b);
/** Finds a fetched document by any of the ids a client may have sent. */
const byId = <T extends { id?: string; _id?: string; sku?: string }>(docs: T[], id: string) =>
  docs.find((d) => d.id === id || d._id === id || sameId(d.id, id) || (d.sku && d.sku === id));

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    // The client puts the idempotency key in the URL, not the body
    // (orders/create/page.tsx calls createOrder(idempotencyKey, ...)).
    const { id: idempotencyKeyFromUrl } = await params;

    const raw = await req.json().catch(() => ({}));
    const parsed = checkoutSchema.safeParse({
      ...raw,
      idempotencyKey: raw.idempotencyKey ?? idempotencyKeyFromUrl,
    });
    if (!parsed.success) {
      return bad('Invalid checkout payload', 400, { errors: parsed.error.flatten().fieldErrors });
    }
    const body = parsed.data;

    // Everything the bill needs is read in one burst: products, offers,
    // settings, the customer, any prescriptions the lens lines point at, and
    // the idempotency check (a retried or double-clicked checkout must not
    // create a second invoice or deduct stock twice).
    const couponCode = body.couponCode ? String(body.couponCode).trim().toUpperCase() : '';
    const comboOfferIds = Array.from(new Set((body.combos || []).map((c) => c.offerId)));
    const rxIds = Array.from(new Set(body.items.map((i) => i.prescriptionId).filter((v): v is string => !!v)));
    const manualNumber = body.invoiceNumber?.trim() || '';
    const invoiceDate = body.invoiceDate ? new Date(body.invoiceDate) : null;
    if (invoiceDate && Number.isNaN(invoiceDate.getTime())) return bad('Invalid bill date');

    // Walk-in details instead of a customer id: the customer who owns the mobile number is reused
    // (missing details filled in), or a new record is written in the same transaction as the sale.
    const walkIn = !body.customerId && body.customer
      ? { fullName: body.customer.fullName, phone: body.customer.phone, email: body.customer.email || undefined, gender: body.customer.gender || undefined, dateOfBirth: body.customer.dateOfBirth || undefined, age: body.customer.age ?? undefined }
      : null;
    if (walkIn && (!walkIn.fullName.trim() || phoneKey(walkIn.phone).length < 6)) return bad('Customer name and a valid mobile number are required');

    const [existing, products, offer, coupon, comboOffers, settingsAll, foundCustomer, prescriptions, numberTaken, at, walkInDnd] = await Promise.all([
      body.idempotencyKey
        ? SanityStore.findWhere<any>('invoice', 'idempotencyKey == $key', { key: body.idempotencyKey })
        : Promise.resolve(null),
      SanityStore.fetchMany<any>('product', body.items.map((i) => i.productId)),
      body.offerId ? SanityStore.fetchOne<any>('offer', String(body.offerId)) : Promise.resolve(null),
      couponCode ? SanityStore.findWhere<any>('offer', 'code == $code', { code: couponCode }) : Promise.resolve(null),
      comboOfferIds.length ? SanityStore.fetchMany<any>('offer', comboOfferIds) : Promise.resolve([] as any[]),
      SanityStore.fetchAll<any>('settings'),
      body.customerId
        ? SanityStore.fetchOne<any>('customer', body.customerId)
        : walkIn
          ? findCustomerByPhone(walkIn.phone)
          : Promise.resolve(null),
      rxIds.length ? SanityStore.fetchMany<any>('prescription', rxIds) : Promise.resolve([] as any[]),
      manualNumber ? SanityStore.findWhere<any>('invoice', 'invoiceNumber == $n', { n: manualNumber }) : Promise.resolve(null),
      requestBranch(req),
      walkIn ? isDndNumber(walkIn.phone) : Promise.resolve(false),
    ]);
    if (existing) {
      return NextResponse.json({ success: true, data: { invoiceId: existing.id, invoice: shapeInvoice(existing), replayed: true } });
    }
    const newCustomer = walkIn && !foundCustomer ? SanityStore.newDoc('customer', customerDraft(walkIn, authGuard.id, walkInDnd)) : null;
    const customer: any = newCustomer ? formatDoc(newCustomer) : foundCustomer;
    const customerBackfill: Record<string, any> = walkIn && foundCustomer ? backfillPatch(foundCustomer, walkIn) : {};
    const settingsDoc: any = settingsAll[0] || null;
    const asOrder = body.asOrder === true && settingsDoc?.orderStage === true && !manualNumber;
    if (numberTaken) return bad(`Bill number ${manualNumber} is already used by another invoice`, 409);

    if (body.offerId && !offer) return bad('Selected offer is no longer available');
    if (couponCode && (!coupon || offerKind(coupon) !== 'COUPON')) return bad(`Coupon ${couponCode} not found`);

    // Prices come from the product record, never from the client; so does GST,
    // unless this person may change it on the bill.
    const lines: PricingLine[] = [];
    const lineProducts: any[] = [];
    const linePowers: (RxPowerSnapshot | null)[] = [];
    const lineFactors: number[] = [];
    const lineStockPowers: (PowerQty | undefined)[] = [];
    const lineUnits: StockUnit[][] = [];
    const unitProducts = products.filter((p: any) => usesUnits(p) && tracksInventory(p));
    const units = unitProducts.length ? await findUnits('productId in $ids && status == "AVAILABLE"', { ids: unitProducts.map((p: any) => p.id) }) : [];
    for (const item of body.items) {
      const product = byId(products, item.productId);
      if (!product) return bad(`Product ${item.productId} not found`);
      if (product.isActive === false) return bad(`${product.name} is not available for sale`);
      if (item.gstPercent !== undefined && item.gstPercent !== (Number(product.gstPercent) || 0) && !canChangeLineGst(settingsDoc, authGuard.role)) {
        return bad(`Only an admin can change the GST on a bill (${product.name})`, 403);
      }

      // Made-to-order / service items (trackInventory=false) are billed without stock.
      const stock = stockAt(product, at);
      const byBox = item.saleUnit === 'BOX' && Number(product.piecesPerBox) > 1;
      if (item.saleUnit === 'BOX' && !(byBox && Number(product.boxPrice) > 0)) return bad(`${product.name} has no box price`);
      const factor = byBox ? Number(product.piecesPerBox) : 1;
      const pieces = item.quantity * factor;
      if (tracksInventory(product) && !allowsNegativeStock(product) && pieces > stock) {
        return bad(`Only ${stock} unit(s) of ${product.name} left in stock${at.all.length > 1 && at.branch ? ` at ${at.branch.name}` : ''}`, 409);
      }

      let power: RxPowerSnapshot | null = null;
      if (item.prescriptionId) {
        const rx = byId(prescriptions, item.prescriptionId);
        if (!rx) return bad(`Prescription ${item.prescriptionId} not found`);
        if (customer && rx.customerId && !sameId(rx.customerId, customer.id)) {
          return bad(`Prescription ${rx.prescriptionNumber || item.prescriptionId} belongs to another customer`);
        }
        power = powerSnapshot(rx, item.eyes || []);
      }

      // A lens stocked by power leaves from the power it was sold in.
      let stockPowers: PowerQty | undefined;
      if (tracksInventory(product) && hasPowerStock(product)) {
        stockPowers = cleanPowers(item.powers);
        if (!stockPowers && power) {
          const derived = powersFromRx(power, pieces, product.powerStockAdd === true);
          if (typeof derived === 'string') return bad(`${product.name}: ${derived}`);
          stockPowers = derived;
        }
        if (!stockPowers) return bad(`Choose the power of ${product.name}, or add a prescription to it`);
        if (powerTotal(stockPowers) !== pieces) return bad(`The powers chosen for ${product.name} do not add up to ${pieces}`);
        const short = allowsNegativeStock(product) ? null : powerShortage(product, stockPowers, powerLabel);
        if (short) return bad(short, 409);
      }
      let chosenUnits: StockUnit[] = [];
      if (tracksInventory(product) && usesUnits(product)) {
        const picked = chooseUnits(units, product.id, pieces, item.unitBarcodes || [], at);
        if (typeof picked === 'string') return bad(picked, 409);
        chosenUnits = picked;
      }
      lineFactors.push(factor);
      lineStockPowers.push(stockPowers);
      lineUnits.push(chosenUnits);

      lines.push({
        productId: product.id,
        name: product.name,
        price: item.nonChargeable ? 0 : Number(byBox ? product.boxPrice : product.sellingPrice) || 0,
        quantity: item.quantity,
        discountPercent: item.nonChargeable ? 0 : item.discountPercent || 0,
        discountAmount: item.nonChargeable ? 0 : item.discountAmount || 0,
        gstPercent: item.gstPercent ?? (Number(product.gstPercent) || 0),
        hsnCode: product.hsnCode,
        categoryId: product.categoryId != null ? String(product.categoryId) : null,
        brand: product.brand || null,
      });
      lineProducts.push(product);
      linePowers.push(power);
    }

    const customerName = customer?.name || customer?.fullName || 'Walk-in Customer';
    const customerPhone = customer?.phone || '';
    const taxMode = normalizeTaxMode(body.taxMode || settingsDoc?.taxMode);

    // Offers, coupons, combos and the cart discount are resolved and priced
    // here with the same library the POS preview uses; the client's numbers
    // are never trusted.
    const loyalty = loyaltyRules(settingsDoc);
    const askedPoints = body.loyaltyPointsRedeemed || 0;
    let wallet: { rev: string; loyaltyPoints?: number } | undefined;
    if (askedPoints) {
      if (!canUsePoints(settingsDoc)) return bad('Using loyalty points is switched off', 409);
      if (!customer) return bad('Choose the customer whose loyalty points are used');
      wallet = (await SanityStore.fetchPaged<any>('customer', '_id == $id', { id: customer.id }, 'order(_createdAt desc)', '[0...1]', '{ loyaltyPoints, "rev": _rev }')).data[0];
    }
    const pricing = computePricing({
      lines,
      offer,
      coupon,
      combos: body.combos || [],
      comboOffers,
      cartDiscount: body.cartDiscount || null,
      loyalty: askedPoints ? { points: askedPoints, balance: Number(wallet?.loyaltyPoints) || 0, pointValue: loyalty.pointValue, minPoints: loyalty.minPoints, maxPercent: loyalty.maxPercent } : null,
      roundToRupee: body.roundToRupee ?? false,
      taxMode,
      rules: settingsDoc?.discountRules || null,
      customerPhone,
    });
    if (pricing.errors.length) return bad(pricing.errors[0], 400, { errors: pricing.errors });
    const totals = pricing.totals;
    const offerDiscountAmount = pricing.breakdown.offerDiscount;

    // Reject overpayment rather than silently swallowing it.
    const paidAmount = body.payments.reduce((sum, p) => sum + p.amount, 0);
    if (paidAmount > totals.grandTotal) {
      return bad(`Payment of ${paidAmount} exceeds the invoice total of ${totals.grandTotal}`);
    }

    const balanceAmount = Math.max(0, totals.grandTotal - paidAmount);
    const status = deriveInvoiceStatus(totals.grandTotal, paidAmount);
    const loyaltyRate = rateOf(loyalty);
    const earnedPoints = pointsFor(loyaltyRate, totals.grandTotal);
    const now = new Date().toISOString();

    // ---- Writes: two requests in all. Every Sanity mutation costs about a
    // second, so numbers are allocated in one transaction and everything else
    // (stock, movements, invoice, lab jobs, coupon, customer) in a second,
    // atomic one: either the whole sale is recorded or nothing is.
    const labLines = totals.items
      .map((line, idx) => ({ line, product: lineProducts[idx], power: linePowers[idx], wearing: tidyWearing(body.items[idx].wearing) }))
      .filter(({ product }) => needsLabJob(product));
    const stockLines = totals.items
      .map((line, idx) => ({ line, product: lineProducts[idx], pieces: line.quantity * lineFactors[idx], powers: lineStockPowers[idx], units: lineUnits[idx] }))
      .filter(({ product }) => tracksInventory(product));

    // The bill, job and customer numbers are read off the counters and the counters are moved
    // inside the sale's own transaction (one write, not two). If another counter took numbers
    // meanwhile the commit answers 409: the numbers are taken again and the sale rebuilt; the
    // third try allocates them the slow, certain way.
    const numberRequests = [
      { series: asOrder ? 'sales-order' : 'invoice', prefix: asOrder ? 'ORD' : 'INV', count: manualNumber ? 0 : 1, start: 1000 },
      { series: 'lab-job', prefix: 'JOB', count: labLines.length, start: 1000 },
      { series: 'customer', prefix: 'CUST', count: newCustomer ? 1 : 0, start: 1000 },
    ];
    let invoiceDoc: any = null;
    for (let attempt = 0; ; attempt++) {
      const reserved = attempt < 2 ? await reserveDocumentNumbers(numberRequests) : null;
      const [[allocatedNumber], jobNumbers, [customerCode]] = reserved ? reserved.numbers : await allocateDocumentNumbers(numberRequests);
      const invoiceNumber = manualNumber || allocatedNumber;

      const labJobDocs = labLines.map(({ line, product, power, wearing }, i) =>
        SanityStore.newDoc('labJob', {
          jobTicketNumber: jobNumbers[i],
          jobTitle: `Lab Job - ${line.name}`,
          invoiceNumber,
          customerId: customer?.id,
          customerName,
          customerPhone,
          productId: product.id,
          productName: line.name,
          quantity: line.quantity,
          prescriptionId: power?.prescriptionId,
          prescriptionNumber: power?.prescriptionNumber || undefined,
          rxEyes: power?.eyes,
          rxPower: power || undefined,
          wearing: wearing || undefined,
          status: 'PENDING',
          ...branchTag(at.branch),
          expectedDate: body.deliveryDate,
          notes: `Auto-created from ${asOrder ? 'order' : 'invoice'} ${invoiceNumber}`,
          createdBy: authGuard.id,
        })
      );
      const labJobIds = labJobDocs.map((d) => d._id);

      invoiceDoc = SanityStore.newDoc('invoice', {
        invoiceNumber,
        ...(asOrder ? { saleStage: 'ORDER', orderNumber: invoiceNumber } : {}),
        ...branchTag(at.branch),
        idempotencyKey: body.idempotencyKey,
        customerId: customer?.id,
        customerName,
        customerPhone,
        prescriptionId: body.prescriptionId ? String(body.prescriptionId) : undefined,
        items: totals.items.map((l, idx) => {
          const power = linePowers[idx];
          return {
            productId: l.productId, name: l.name, price: l.price, quantity: l.quantity,
            discountPercent: l.discountPercent, gstPercent: l.gstPercent, hsnCode: l.hsnCode,
            grossAmount: l.grossAmount, discountAmount: l.discountAmount, taxableAmount: l.taxableAmount,
            taxAmount: l.taxAmount, total: l.total,
            nonChargeable: body.items[idx].nonChargeable || undefined,
            ...(lineFactors[idx] > 1 ? { unitFactor: lineFactors[idx], saleUnit: 'BOX' } : {}),
            powers: lineStockPowers[idx],
            unitBarcodes: lineUnits[idx].length ? lineUnits[idx].map((u) => u.barcode) : undefined,
            // Cost at the time of sale, so later price changes do not rewrite past profit.
            costPrice: (Number(lineProducts[idx].costPrice) || 0) * lineFactors[idx],
            prescriptionId: power?.prescriptionId,
            prescriptionNumber: power?.prescriptionNumber || undefined,
            rxEyes: power?.eyes,
            rxPower: power || undefined,
            wearing: tidyWearing(body.items[idx].wearing) || undefined,
          };
        }),
        offerId: offer?.id, offerName: offer?.name, offerDiscountAmount,
        lineDiscountAmount: pricing.breakdown.lineDiscount,
        comboDiscountAmount: pricing.breakdown.comboDiscount,
        comboByProduct: pricing.comboByProduct,
        combos: body.combos || [],
        couponId: coupon?.id, couponCode: coupon?.code, couponDiscountAmount: pricing.breakdown.couponDiscount,
        cartDiscount: body.cartDiscount || null, cartDiscountAmount: pricing.breakdown.cartDiscount,
        roundToRupee: body.roundToRupee ?? false,
        taxMode,
        notes: body.notes?.trim() || undefined,
        deliveryDate: body.deliveryDate, salespersonId: body.salespersonId ? String(body.salespersonId) : undefined,
        grossAmount: totals.grossAmount, totalAmount: totals.taxableAmount,
        discountAmount: totals.discountAmount, taxTotal: totals.taxAmount,
        cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst, roundOff: totals.roundOff,
        finalAmount: totals.grandTotal, grandTotal: totals.grandTotal,
        paidAmount, balanceAmount, status,
        payments: body.payments.map((p) => ({
          ...p, amount: p.amount, paymentMethod: p.method, status: 'COMPLETED',
          recordedAt: now, recordedBy: authGuard.id,
        })),
        labJobIds: labJobIds.length ? labJobIds : undefined,
        // Kept so that cancelling, editing or returning the bill can put the points right.
        ...(customer ? { loyaltyRate, loyaltyPointsEarned: earnedPoints } : {}),
        ...(askedPoints ? { loyaltyPointsRedeemed: askedPoints, loyaltyDiscountAmount: pricing.breakdown.pointsDiscount } : {}),
        deliveryStatus: 'PENDING', invoiceDate: invoiceDate ? invoiceDate.toISOString() : now, createdBy: authGuard.id,
      });
      for (const job of labJobDocs) job.invoiceId = invoiceDoc._id;

      let tx = SanityStore.transaction();
      if (newCustomer) {
        // A first-time customer starts with this sale's figures; no separate request, no later patch.
        tx = tx.create(Object.assign(newCustomer, {
          customerCode,
          totalPurchases: roundToSafe(totals.grandTotal),
          balance: roundToSafe(balanceAmount),
          loyaltyPoints: earnedPoints - askedPoints,
          lastVisit: now,
        }));
      }
      tx = tx.create(invoiceDoc);
      for (const job of labJobDocs) tx = tx.create(job);
      for (const { product, pieces, powers, units: sold } of stockLines) {
        // Atomic decrement, so two counters selling the same frame at once
        // cannot both write the same "stock - 1".
        const move = { delta: -pieces, branch: at.branch, powers: powerChange(powers, undefined) };
        tx = tx.patch(product.id, (p: Patch) => stockPatch(p, product, move));
        tx = tx.create(movementDoc(product, move, { type: 'SALE', referenceType: 'INVOICE', referenceId: invoiceNumber, notes: `Sale from ${asOrder ? 'order' : 'invoice'} ${invoiceNumber}`, userId: authGuard.id }));
        for (const unit of sold) tx = moveUnit(tx, unit, 'SOLD', `Sold on ${invoiceNumber}`, authGuard.id, { invoiceId: invoiceDoc._id, invoiceNumber });
      }
      // A coupon is spent once the invoice exists.
      if (coupon && pricing.breakdown.couponDiscount > 0) {
        tx = tx.patch(coupon.id, (p: Patch) => p.setIfMissing({ usedCount: 0 }).inc({ usedCount: 1 }).set({ updatedAt: now }));
      }
      if (customer && !newCustomer) {
        // Points being used must still be there: two counters cannot spend the same ones.
        tx = tx.patch(customer.id, (p: Patch) => (wallet ? p.ifRevisionId(wallet.rev) : p).setIfMissing({ loyaltyPoints: 0 }).inc({ loyaltyPoints: earnedPoints - askedPoints }).set({
          ...customerBackfill,
          totalPurchases: roundToSafe((Number(customer.totalPurchases) || 0) + totals.grandTotal),
          balance: roundToSafe((Number(customer.balance) || 0) + balanceAmount),
          lastVisit: now,
          updatedAt: now,
        }));
      }
      if (reserved) tx = reserved.guard(tx);
      try {
        await tx.commit();
        break;
      } catch (e: any) {
        if (e?.statusCode !== 409) throw e;
        if (reserved && attempt < 2) continue;
        return bad("The customer's details or the stock changed meanwhile. Check the bill and try again.", 409);
      }
    }
    const newInvoice: any = formatDoc(invoiceDoc);
    if (newCustomer) messageWelcome(customer);
    // An old bill typed in later is not news to the customer.
    if (!invoiceDate || Date.now() - invoiceDate.getTime() < 2 * 86_400_000) messageAboutBill(asOrder ? 'ORDER_BOOKED' : 'INVOICE', newInvoice.id);

    // The bill in the shape GET /api/invoices/:id gives, so the screen can print it without asking again.
    return NextResponse.json({
      success: true,
      data: { invoiceId: newInvoice.id, invoice: shapeInvoice(newInvoice, { customer }), customerId: customer?.id },
    });
  } catch (error: any) {
    console.error('Checkout error:', error);
    const message = /customer name and a valid mobile/i.test(String(error?.message)) ? error.message : 'Checkout failed';
    return NextResponse.json({ success: false, message }, { status: message === 'Checkout failed' ? 500 : 400 });
  }
}

function roundToSafe(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
