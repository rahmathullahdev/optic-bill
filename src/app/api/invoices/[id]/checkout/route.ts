import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { computeInvoiceTotals, deriveInvoiceStatus } from '@/lib/billing';
import { findOrCreateCustomer } from '@/lib/customers/duplicates';
import { computePricing, type PricingLine } from '@/lib/pricing';
import { offerKind } from '@/types/offer';

const checkoutSchema = z.object({
  customerId: z.union([z.string(), z.number()]).transform(v => String(v)).nullish(),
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
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  discountAmount: z.coerce.number().min(0).optional(),
  roundToRupee: z.boolean().optional(),
  offerId: z.union([z.string(), z.number()]).transform(v => String(v)).nullish(),
  deliveryDate: z.string().nullish(),
  salespersonId: z.union([z.string(), z.number()]).transform(v => String(v)).nullish(),
  prescriptionId: z.union([z.string(), z.number()]).transform(v => String(v)).nullish(),
  loyaltyPointsRedeemed: z.coerce.number().min(0).optional(),
  items: z.array(z.object({
    productId: z.union([z.string(), z.number()]).transform(v => String(v)).pipe(z.string().min(1)),
    quantity: z.coerce.number().int().positive().max(9999),
    discountPercent: z.coerce.number().min(0).max(100).optional(),
    /** Flat discount on the line, in paise. */
    discountAmount: z.coerce.number().min(0).optional(),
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
  payments: z.array(z.object({
    method: z.enum(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'CHEQUE']),
    amount: z.coerce.number().int().min(0),
    reference: z.string().nullish(),
    notes: z.string().nullish(),
  })).default([]),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    // The client puts the idempotency key in the URL, not the body
    // (orders/create/page.tsx:328 calls createOrder(idempotencyKey, ...)).
    const { id: idempotencyKeyFromUrl } = await params;

    const raw = await req.json().catch(() => ({}));
    const parsed = checkoutSchema.safeParse({
      ...raw,
      idempotencyKey: raw.idempotencyKey ?? idempotencyKeyFromUrl,
    });
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Invalid checkout payload',
          errors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }
    const body = parsed.data;

    // Idempotency: a retried or double-clicked checkout must not create a second
    // invoice or deduct stock twice.
    if (body.idempotencyKey) {
      const existing = await SanityStore.findWhere(
        'invoice',
        'idempotencyKey == $key',
        { key: body.idempotencyKey }
      );
      if (existing) {
        return NextResponse.json({
          success: true,
          data: { invoiceId: existing.id, invoice: existing, replayed: true },
        });
      }
    }

    // Prices and tax come from the product record, never from the client.
    const lines = [] as PricingLine[];

    for (const item of body.items) {
      const product: any = await SanityStore.fetchOne('product', item.productId);

      if (!product) {
        return NextResponse.json(
          { success: false, message: `Product ${item.productId} not found` },
          { status: 400 }
        );
      }
      if (product.isActive === false) {
        return NextResponse.json(
          { success: false, message: `${product.name} is not available for sale` },
          { status: 400 }
        );
      }

      // Made-to-order / service items (trackInventory=false) are billed without stock.
      const stock = Number(product.stockQuantity ?? product.stock ?? 0) || 0;
      if (product.trackInventory !== false && product.isLabOrderItem !== true && item.quantity > stock) {
        return NextResponse.json(
          {
            success: false,
            message: `Only ${stock} unit(s) of ${product.name} left in stock`,
          },
          { status: 409 }
        );
      }

      lines.push({
        productId: product.id,
        name: product.name,
        price: Number(product.sellingPrice) || 0,
        quantity: item.quantity,
        discountPercent: item.discountPercent || 0,
        discountAmount: item.discountAmount || 0,
        gstPercent: Number(product.gstPercent) || 0,
        hsnCode: product.hsnCode,
        categoryId: product.categoryId != null ? String(product.categoryId) : null,
        brand: product.brand || null,
      });
    }

    // Offers, coupons, combos and the cart discount are resolved and priced
    // here with the same library the POS preview uses; the client's numbers
    // are never trusted.
    let offer: any = null;
    if (body.offerId) {
      offer = await SanityStore.fetchOne('offer', String(body.offerId));
      if (!offer) return NextResponse.json({ success: false, message: 'Selected offer is no longer available' }, { status: 400 });
    }
    let coupon: any = null;
    const couponCode = body.couponCode ? String(body.couponCode).trim().toUpperCase() : '';
    if (couponCode) {
      coupon = await SanityStore.findWhere('offer', 'code == $code', { code: couponCode });
      if (!coupon || offerKind(coupon) !== 'COUPON') {
        return NextResponse.json({ success: false, message: `Coupon ${couponCode} not found` }, { status: 400 });
      }
    }
    const comboOffers: any[] = [];
    for (const app of body.combos || []) {
      if (comboOffers.some((o) => String(o.id) === app.offerId)) continue;
      const o = await SanityStore.fetchOne('offer', app.offerId);
      if (o) comboOffers.push(o);
    }
    const settingsDoc: any = (await SanityStore.fetchAll('settings'))[0] || null;

    // The customer is needed now for coupons tied to one mobile number.
    let customer: any = null;
    if (body.customerId) {
      customer = await SanityStore.fetchOne('customer', body.customerId);
    } else if (body.customer) {
      const resolved = await findOrCreateCustomer(
        {
          fullName: body.customer.fullName,
          phone: body.customer.phone,
          email: body.customer.email || undefined,
          gender: body.customer.gender || undefined,
          dateOfBirth: body.customer.dateOfBirth || undefined,
          age: body.customer.age ?? undefined,
        },
        authGuard.id
      );
      customer = resolved.customer;
    }
    const customerName = customer?.name || customer?.fullName || 'Walk-in Customer';
    const customerPhone = customer?.phone || '';

    const pricing = computePricing({
      lines,
      offer,
      coupon,
      combos: body.combos || [],
      comboOffers,
      cartDiscount: body.cartDiscount || null,
      roundToRupee: body.roundToRupee ?? false,
      rules: settingsDoc?.discountRules || null,
      customerPhone,
    });
    if (pricing.errors.length) {
      return NextResponse.json({ success: false, message: pricing.errors[0], errors: pricing.errors }, { status: 400 });
    }
    const totals = pricing.totals;
    const offerDiscountAmount = pricing.breakdown.offerDiscount;

    // Reject overpayment rather than silently swallowing it.
    const paidAmount = body.payments.reduce((sum, p) => sum + p.amount, 0);
    if (paidAmount > totals.grandTotal) {
      return NextResponse.json(
        {
          success: false,
          message: `Payment of ${paidAmount} exceeds the invoice total of ${totals.grandTotal}`,
        },
        { status: 400 }
      );
    }

    const balanceAmount = Math.max(0, totals.grandTotal - paidAmount);
    const status = deriveInvoiceStatus(totals.grandTotal, paidAmount);

    const invoiceNumber = await nextDocumentNumber('invoice', 'INV', 1000);

    // Deduct stock with compensation on failure. For custom/lab items (trackInventory=false)
    // we do not block or deduct stock.
    const deducted: { id: string; qty: number; prev: number }[] = [];
    try {
      for (const line of totals.items) {
        const product: any = await SanityStore.fetchOne('product', line.productId);
        if (!product) continue;
        if (product.trackInventory === false || product.isLabOrderItem === true) continue;
        const stock = Number(product.stockQuantity ?? product.stock ?? 0) || 0;
        if (line.quantity > stock) {
          throw Object.assign(new Error(`Stock changed for ${line.name}. Please retry.`), { status: 409 });
        }
        const newStock = stock - line.quantity;
        await SanityStore.update('product', product.id, { stockQuantity: newStock, stock: newStock });
        deducted.push({ id: product.id, qty: line.quantity, prev: stock });
        await SanityStore.create('inventoryMovement', {
          productId: product.id,
          productName: product.name,
          movementType: 'SALE',
          quantityChange: -line.quantity,
          quantity: line.quantity,
          previousQuantity: stock,
          newQuantity: newStock,
          referenceType: 'INVOICE',
          referenceId: invoiceNumber,
          notes: `Sale from invoice ${invoiceNumber}`,
          createdBy: authGuard.id,
          createdAt: new Date().toISOString(),
          movementDate: new Date().toISOString(),
          product: { id: product.id, name: product.name, sku: product.sku || '' },
        }).catch(() => null);
      }
    } catch (stockErr: any) {
      for (const d of deducted) {
        await SanityStore.update('product', d.id, { stockQuantity: d.prev, stock: d.prev }).catch(() => null);
      }
      return NextResponse.json({ success: false, message: stockErr.message || 'Stock update failed' }, { status: stockErr.status || 409 });
    }

    let newInvoice: any;
    try {
      newInvoice = await SanityStore.create('invoice', {
        invoiceNumber,
        idempotencyKey: body.idempotencyKey,
        customerId: customer?.id,
        customerName,
        customerPhone,
        prescriptionId: body.prescriptionId ? String(body.prescriptionId) : undefined,
        items: totals.items.map((l) => ({
          productId: l.productId, name: l.name, price: l.price, quantity: l.quantity,
          discountPercent: l.discountPercent, gstPercent: l.gstPercent, hsnCode: l.hsnCode,
          grossAmount: l.grossAmount, discountAmount: l.discountAmount, taxableAmount: l.taxableAmount,
          taxAmount: l.taxAmount, total: l.total,
        })),
        offerId: offer?.id, offerName: offer?.name, offerDiscountAmount,
        lineDiscountAmount: pricing.breakdown.lineDiscount,
        comboDiscountAmount: pricing.breakdown.comboDiscount,
        comboByProduct: pricing.comboByProduct,
        combos: body.combos || [],
        couponId: coupon?.id, couponCode: coupon?.code, couponDiscountAmount: pricing.breakdown.couponDiscount,
        cartDiscount: body.cartDiscount || null, cartDiscountAmount: pricing.breakdown.cartDiscount,
        roundToRupee: body.roundToRupee ?? false,
        deliveryDate: body.deliveryDate, salespersonId: body.salespersonId ? String(body.salespersonId) : undefined,
        grossAmount: totals.grossAmount, totalAmount: totals.taxableAmount,
        discountAmount: totals.discountAmount, taxTotal: totals.taxAmount,
        cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst, roundOff: totals.roundOff,
        finalAmount: totals.grandTotal, grandTotal: totals.grandTotal,
        paidAmount, balanceAmount, status,
        payments: body.payments.map((p) => ({
          ...p, amount: p.amount, paymentMethod: p.method, status: 'COMPLETED',
          recordedAt: new Date().toISOString(), recordedBy: authGuard.id,
        })),
        deliveryStatus: 'PENDING', invoiceDate: new Date().toISOString(), createdBy: authGuard.id,
      });
    } catch (createErr) {
      for (const d of deducted) {
        await SanityStore.update('product', d.id, { stockQuantity: d.prev, stock: d.prev }).catch(() => null);
      }
      throw createErr;
    }

    // A coupon is spent once the invoice exists.
    if (coupon && pricing.breakdown.couponDiscount > 0) {
      await SanityStore.update('offer', coupon.id, { usedCount: Number(coupon.usedCount || 0) + 1 }).catch(() => null);
    }

    // Auto-create lab jobs for Rx/custom items
    const labJobIds: string[] = [];
    for (const line of totals.items) {
      const product: any = await SanityStore.fetchOne('product', line.productId);
      if (!product) continue;
      const needsLab = product.isLabOrderItem === true || product.trackInventory === false || ['LENS', 'CONTACT_LENS'].includes(String(product.productType || ''));
      if (!needsLab) continue;
      const jobTicketNumber = await nextDocumentNumber('lab-job', 'JOB', 1000);
      const job = await SanityStore.create('labJob', {
        jobTicketNumber, jobTitle: `Lab Job - ${line.name}`, invoiceId: newInvoice.id,
        customerId: customer?.id, status: 'PENDING', expectedDate: body.deliveryDate,
        notes: `Auto-created from invoice ${invoiceNumber}`,
      }).catch(() => null);
      if (job?.id) labJobIds.push(job.id);
    }
    if (labJobIds.length) await SanityStore.update('invoice', newInvoice.id, { labJobIds });

    if (customer) {
      // Loyalty points: 1 pt per ₹1 spent (totals.grandTotal / 100 paise)
      const earnedPoints = Math.floor(totals.grandTotal / 100);
      const redeemed = Number(body.loyaltyPointsRedeemed) || 0;
      const currentLoyalty = Number(customer.loyaltyPoints) || 0;
      const updatedLoyalty = Math.max(0, currentLoyalty - redeemed + earnedPoints);

      await SanityStore.update('customer', customer.id, {
        totalPurchases: roundToSafe((Number(customer.totalPurchases) || 0) + totals.grandTotal),
        balance: roundToSafe((Number(customer.balance) || 0) + balanceAmount),
        loyaltyPoints: updatedLoyalty,
        lastVisit: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      data: { invoiceId: newInvoice.id, invoice: newInvoice, customerId: customer?.id },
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