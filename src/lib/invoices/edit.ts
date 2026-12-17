import type { Patch } from '@sanity/client';
import { SanityStore, allocateDocumentNumbers } from '@/lib/sanity/db';
import { computePricing, type PricingLine } from '@/lib/pricing';
import { deriveInvoiceStatus, normalizeTaxMode, roundMoney } from '@/lib/billing';
import { billPoints, pointsFor } from '@/lib/offers/loyalty';
import { tracksInventory, allowsNegativeStock, needsLabJob } from '@/lib/products/product-type';
import { invoiceDeliveryPatch } from '@/lib/lab-jobs/sync';
import { branchContext } from '@/lib/branches';
import { movementDoc, powerChange, powerShortage, stockAt, stockPatch } from '@/lib/inventory/stock';
import { hasPowerStock, powerLabel, powersFromRx, type PowerQty } from '@/lib/inventory/powers';
import { chooseUnits, findUnits, moveUnit, usesUnits, type StockUnit } from '@/lib/inventory/units';
import { flatLineDiscount } from './line-discount';

/** An error with the HTTP status the route should answer with. */
export class InvoiceEditError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface EditItemInput {
  productId: string;
  quantity: number;
  /** Omit both discounts to keep what the line was billed with. */
  discountPercent?: number;
  /** Flat discount on the line, in paise. */
  discountAmount?: number;
  /** Given free with the order (case, cloth, solution): billed at zero. */
  nonChargeable?: boolean;
}

const same = (a: unknown, b: unknown) => String(a ?? '') !== '' && String(a) === String(b);
const summary = (items: any[]) => items.map((i) => ({
  productId: String(i.productId || ''), name: i.name || i.productName || '', quantity: Number(i.quantity) || 0,
  price: Number(i.price ?? i.unitPrice ?? 0), total: Number(i.total ?? i.lineTotal ?? 0),
}));

/**
 * Changes the items of a bill after checkout. Totals are recomputed with the
 * checkout pricing library: lines already on the bill keep their billed price,
 * GST rate and prescription; new lines take the product's current price.
 * Stock, lab jobs, the customer's totals and an editHistory entry are written
 * in one transaction, guarded by the revision the numbers were computed from.
 *
 * With `preview` nothing is written and only the new totals are returned.
 */
export async function applyInvoiceEdit(
  invoiceId: string,
  newItems: EditItemInput[],
  opts: { user: { id: string; name?: string | null }; reason?: string; preview?: boolean }
) {
  const { data: [invoice] } = await SanityStore.fetchPaged<any>('invoice', '_id == $id', { id: invoiceId }, 'order(_createdAt desc)', '[0...1]', '{ ..., "rev": _rev }');
  if (!invoice) throw new InvoiceEditError('Invoice not found', 404);

  if (['VOID', 'CANCELLED', 'REFUNDED', 'DRAFT'].includes(String(invoice.status).toUpperCase())) throw new InvoiceEditError(`A ${String(invoice.status).toLowerCase()} invoice cannot be edited`, 409);
  const oldItems: any[] = Array.isArray(invoice.items) ? invoice.items : [];
  if (!oldItems.length) throw new InvoiceEditError('This older bill keeps its lines separately and cannot have its items changed', 409);
  if (Number(invoice.returnedAmount) > 0 || invoice.hasReturns) throw new InvoiceEditError('Items on this bill were already returned, so its items can no longer be changed', 409);
  const oldIds = oldItems.map((i) => String(i.productId));
  const newIds = newItems.map((i) => String(i.productId));
  if (new Set(oldIds).size !== oldIds.length) throw new InvoiceEditError('This bill lists the same product on more than one line; void it and bill again to change it', 409);
  if (new Set(newIds).size !== newIds.length) throw new InvoiceEditError('Each product can be on the bill only once; change its quantity instead');

  const allIds = Array.from(new Set([...oldIds, ...newIds]));
  const [products, settingsAll, offer, coupon, comboOffers, customer, jobs, at] = await Promise.all([
    SanityStore.fetchMany<any>('product', allIds),
    SanityStore.fetchAll<any>('settings'),
    invoice.offerId ? SanityStore.fetchOne<any>('offer', String(invoice.offerId)) : null,
    invoice.couponId ? SanityStore.fetchOne<any>('offer', String(invoice.couponId)) : null,
    invoice.combos?.length ? SanityStore.fetchMany<any>('offer', invoice.combos.map((c: any) => c.offerId)) : [],
    invoice.customerId ? SanityStore.fetchOne<any>('customer', String(invoice.customerId)) : null,
    SanityStore.fetchAll<any>('labJob', 'invoiceId == $invoiceId', { invoiceId: String(invoice.id) }),
    branchContext(invoice.branchId),
  ]);
  const productOf = (id: unknown) => products.find((p: any) => same(p.id, id));
  const settings: any = settingsAll[0] || null;

  const lines: PricingLine[] = newItems.map((it) => {
    const product = productOf(it.productId);
    const old = oldItems.find((o) => same(o.productId, it.productId));
    if (!product && !old) throw new InvoiceEditError(`Product ${it.productId} not found`, 404);
    if (!old && product.isActive === false) throw new InvoiceEditError(`${product.name} is not available for sale`);
    const keepDiscount = old && it.discountPercent === undefined && it.discountAmount === undefined;
    return {
      productId: String(it.productId),
      name: old?.name || product?.name,
      // A line that was free and no longer is takes the product's price.
      price: it.nonChargeable ? 0 : Number(old && !(old.nonChargeable && product) ? old.price ?? old.unitPrice : product.sellingPrice) || 0,
      quantity: it.quantity,
      discountPercent: keepDiscount ? Number(old.discountPercent) || 0 : it.discountPercent || 0,
      discountAmount: keepDiscount ? flatLineDiscount(old, invoice.comboByProduct?.[String(it.productId)]) : it.discountAmount || 0,
      gstPercent: Number(old ? old.gstPercent : product.gstPercent) || 0,
      hsnCode: old?.hsnCode || product?.hsnCode,
      categoryId: product?.categoryId != null ? String(product.categoryId) : null,
      brand: product?.brand || null,
    };
  });

  // Offers are judged as of the bill's own date, and this bill's own use of a
  // single-use coupon does not count against it. One that no longer fits the
  // changed items comes off, and the caller is told which.
  const combos = (invoice.combos || []).filter((c: any) => newIds.includes(String(c.productIdA)) && newIds.includes(String(c.productIdB)));
  const ownCoupon = coupon ? { ...coupon, usedCount: Math.max(0, (Number(coupon.usedCount) || 0) - 1) } : null;
  // Points keep the worth they were spent at; any that no longer fit go back to the customer.
  const earned = billPoints(invoice, settings?.loyaltyBalances);
  const pointsSpent = Number(invoice.loyaltyDiscountAmount) > 0 ? earned.redeemed : 0;
  const price = (use: { offer: boolean; coupon: boolean; combos: boolean }) => computePricing({
    lines,
    offer: use.offer ? offer : null,
    coupon: use.coupon ? ownCoupon : null,
    combos: use.combos ? combos : [],
    comboOffers,
    cartDiscount: invoice.cartDiscount || null,
    loyalty: pointsSpent ? { points: pointsSpent, balance: pointsSpent, pointValue: earned.rate.value, clamp: true } : null,
    roundToRupee: !!invoice.roundToRupee,
    taxMode: normalizeTaxMode(invoice.taxMode || settings?.taxMode),
    rules: settings?.discountRules || null,
    customerPhone: invoice.customerPhone || '',
    now: new Date(invoice.invoiceDate || invoice.createdAt),
  });
  const attempts = [
    { offer: true, coupon: true, combos: true }, { offer: true, coupon: false, combos: true },
    { offer: false, coupon: true, combos: true }, { offer: true, coupon: true, combos: false },
    { offer: false, coupon: false, combos: false },
  ];
  const firstTry = price(attempts[0]);
  let used = attempts[0];
  let pricing = firstTry;
  for (const attempt of attempts.slice(1)) {
    if (!pricing.errors.length) break;
    used = attempt;
    pricing = price(attempt);
  }
  if (pricing.errors.length) throw new InvoiceEditError(firstTry.errors[0]);
  const keptCombos = used.combos ? combos : [];
  const couponDropped = !!coupon && !used.coupon;
  const offerDropped = !!offer && !used.offer;
  const pointsFreed = pointsSpent - pricing.points.used;
  const dropped = [
    ...(couponDropped ? [`Coupon ${coupon.code}`] : []),
    ...(offerDropped ? [`Offer "${offer.name}"`] : []),
    ...((invoice.combos?.length || 0) > keptCombos.length ? ['Combo offer'] : []),
    ...(pointsFreed ? [`${pointsFreed} of the loyalty points`] : []),
  ];

  const { totals, breakdown } = pricing;
  const oldGrand = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount) || 0;
  const oldBalance = Number(invoice.balanceAmount) || 0;
  const paidAmount = Number(invoice.paidAmount ?? invoice.amountPaid) || 0;
  const balanceAmount = Math.max(0, roundMoney(totals.grandTotal - paidAmount));
  const result = {
    subtotal: totals.grossAmount, discountTotal: totals.discountAmount, taxTotal: totals.taxAmount,
    grandTotal: totals.grandTotal, amountPaid: paidAmount, balanceAmount, dropped,
  };
  if (paidAmount > totals.grandTotal) {
    throw new InvoiceEditError(`₹${(paidAmount / 100).toFixed(2)} is already collected, more than the new total of ₹${(totals.grandTotal / 100).toFixed(2)}. Use a sales return to give money back.`, 409);
  }

  // Quantity change per product drives both stock and lab jobs.
  const qty = (list: { productId?: unknown; quantity?: unknown }[], id: string) => Number(list.find((i) => same(i.productId, id))?.quantity) || 0;
  const changes = allIds.map((id) => ({ id, product: productOf(id), from: qty(oldItems, id), to: qty(newItems, id) })).filter((c) => c.from !== c.to);
  const oldLine = (id: string) => oldItems.find((i) => same(i.productId, id));
  const factorOf = (id: string) => Number(oldLine(id)?.unitFactor) || 1;
  /** Powers of a line at its new quantity, worked out the way it was sold. */
  const powersAt = (id: string, product: any, to: number): PowerQty | undefined => {
    const old = oldLine(id);
    if (!to || !(old?.powers || hasPowerStock(product))) return undefined;
    const pieces = to * factorOf(id);
    const keys = Object.keys(old?.powers || {});
    if (keys.length === 1) return { [keys[0]]: pieces };
    const fromRx = old?.rxPower ? powersFromRx(old.rxPower, pieces, product.powerStockAdd === true) : 'choose its power on a new bill instead';
    if (typeof fromRx === 'string') throw new InvoiceEditError(`${product.name} is stocked by power: ${fromRx}`, 409);
    return fromRx;
  };
  const stockChanges = changes.filter((c) => c.product && tracksInventory(c.product)).map((c) => {
    const powers = powersAt(c.id, c.product, c.to);
    return { id: c.id, product: c.product, delta: (c.to - c.from) * factorOf(c.id), stock: stockAt(c.product, at), powers, powerDelta: powerChange(powers, oldLine(c.id)?.powers) };
  });
  for (const { product, delta, stock, powerDelta } of stockChanges) {
    if (allowsNegativeStock(product)) continue;
    if (delta > stock) throw new InvoiceEditError(`Only ${stock} more unit(s) of ${product.name} in stock`, 409);
    const taken = Object.fromEntries(Object.entries(powerDelta || {}).filter(([, d]) => d < 0).map(([k, d]) => [k, -d]));
    const short = powerShortage(product, taken, powerLabel);
    if (short) throw new InvoiceEditError(short, 409);
  }
  const jobChanges = changes.filter((c) => c.product && needsLabJob(c.product)).map((c) => ({ ...c, job: jobs.find((j) => same(j.productId, c.id)) }));
  for (const { job } of jobChanges) {
    if (job && job.status !== 'PENDING') throw new InvoiceEditError(`${job.productName} is already with the lab (${job.jobTicketNumber}); its quantity cannot be changed`, 409);
  }
  if (opts.preview) return result;

  const now = new Date().toISOString();
  const label = invoice.invoiceNumber || invoice.id;
  const unitIds = stockChanges.filter((c) => usesUnits(c.product)).map((c) => c.product.id);
  const units = unitIds.length ? await findUnits('productId in $ids && (status == "AVAILABLE" || (status == "SOLD" && invoiceId == $inv))', { ids: unitIds, inv: String(invoice.id) }) : [];
  const unitMoves = stockChanges.filter((c) => usesUnits(c.product)).map((c) => {
    const onBill = units.filter((u) => u.status === 'SOLD' && u.productId === c.product.id);
    const back = c.delta < 0 ? onBill.slice(c.delta) : [];
    const out = c.delta > 0 ? (chooseUnits(units, c.product.id, c.delta, [], at) as StockUnit[]) : [];
    return { id: c.id, back, out, barcodes: [...onBill.filter((u) => !back.includes(u)), ...out].map((u) => u.barcode) };
  });
  const newJobs = jobChanges.filter((c) => !c.job && c.from === 0);
  const [jobNumbers] = newJobs.length ? await allocateDocumentNumbers([{ series: 'lab-job', prefix: 'JOB', count: newJobs.length, start: 1000 }]) : [[]];
  const jobDocs = newJobs.map((c, i) => SanityStore.newDoc('labJob', {
    jobTicketNumber: jobNumbers[i], jobTitle: `Lab Job - ${c.product.name}`,
    invoiceId: String(invoice.id), invoiceNumber: label,
    customerId: invoice.customerId, customerName: invoice.customerName, customerPhone: invoice.customerPhone,
    productId: c.product.id, productName: c.product.name, quantity: c.to,
    status: 'PENDING', expectedDate: invoice.deliveryDate,
    ...(invoice.branchId ? { branchId: invoice.branchId, branchName: invoice.branchName } : {}),
    notes: `Added when invoice ${label} was edited`, createdBy: opts.user.id,
  }));
  const removedJobs = jobChanges.filter((c) => c.job && c.to === 0).map((c) => c.job);

  const items = totals.items.map((l) => {
    const old = oldItems.find((o) => same(o.productId, l.productId));
    return {
      // Prescription snapshot and any other detail recorded on the billed line.
      costPrice: Number(productOf(l.productId)?.costPrice) || 0,
      ...(old || {}),
      productId: l.productId, name: l.name, price: l.price, quantity: l.quantity,
      discountPercent: l.discountPercent, gstPercent: l.gstPercent, hsnCode: l.hsnCode,
      grossAmount: l.grossAmount, discountAmount: l.discountAmount, taxableAmount: l.taxableAmount,
      taxAmount: l.taxAmount, total: l.total,
      ...(stockChanges.some((c) => same(c.id, l.productId)) ? { powers: stockChanges.find((c) => same(c.id, l.productId))!.powers } : {}),
      ...(unitMoves.some((c) => same(c.id, l.productId)) ? { unitBarcodes: unitMoves.find((c) => same(c.id, l.productId))!.barcodes } : {}),
      nonChargeable: !!newItems.find((i) => same(i.productId, l.productId))?.nonChargeable,
    };
  });
  const status = deriveInvoiceStatus(totals.grandTotal, paidAmount);
  const set: Record<string, unknown> = {
    items, combos: keptCombos, comboByProduct: pricing.comboByProduct,
    lineDiscountAmount: breakdown.lineDiscount, comboDiscountAmount: breakdown.comboDiscount,
    offerDiscountAmount: breakdown.offerDiscount, couponDiscountAmount: breakdown.couponDiscount, cartDiscountAmount: breakdown.cartDiscount,
    ...(pointsSpent ? { loyaltyDiscountAmount: breakdown.pointsDiscount, loyaltyPointsRedeemed: pricing.points.used } : {}),
    ...(earned.recorded && customer ? { loyaltyPointsEarned: pointsFor(earned.rate, totals.grandTotal) } : {}),
    grossAmount: totals.grossAmount, totalAmount: totals.taxableAmount, discountAmount: totals.discountAmount, taxTotal: totals.taxAmount,
    cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst, roundOff: totals.roundOff,
    finalAmount: totals.grandTotal, grandTotal: totals.grandTotal, balanceAmount, status,
    editHistory: [...(invoice.editHistory || []), {
      editedAt: now, editedBy: opts.user.id, editedByName: opts.user.name || opts.user.id, reason: opts.reason || null, dropped,
      before: { items: summary(oldItems), grandTotal: oldGrand, balanceAmount: oldBalance },
      after: { items: summary(items), grandTotal: totals.grandTotal, balanceAmount },
    }],
    updatedAt: now,
    // Only bills that already carry these older field names get them refreshed.
    ...(invoice.subtotal !== undefined ? { subtotal: totals.grossAmount } : {}),
    ...(invoice.discountTotal !== undefined ? { discountTotal: totals.discountAmount } : {}),
    ...(invoice.taxAmount !== undefined ? { taxAmount: totals.taxAmount } : {}),
    ...(invoice.itemCount !== undefined ? { itemCount: items.length } : {}),
    ...(invoice.paymentStatus !== undefined ? { paymentStatus: status === 'PENDING' ? 'UNPAID' : status } : {}),
  };
  if (jobDocs.length || removedJobs.length) {
    Object.assign(set, invoiceDeliveryPatch(invoice, [...jobs.filter((j) => !removedJobs.includes(j)), ...jobDocs], now));
  }
  const unset = [...(couponDropped ? ['couponId', 'couponCode'] : []), ...(offerDropped ? ['offerId', 'offerName'] : [])];

  let tx = SanityStore.transaction().patch(String(invoice._id), (p: Patch) => {
    const q = p.ifRevisionId(invoice.rev).set(set);
    return unset.length ? q.unset(unset) : q;
  });
  for (const doc of jobDocs) tx = tx.create(doc);
  for (const job of removedJobs) tx = tx.delete(String(job._id));
  for (const c of jobChanges) if (c.job && c.to > 0) tx = tx.patch(String(c.job._id), (p: Patch) => p.set({ quantity: c.to, updatedAt: now }));
  for (const { product, delta, powerDelta } of stockChanges) {
    const move = { delta: -delta, branch: at.branch, powers: powerDelta };
    tx = tx.patch(String(product._id), (p: Patch) => stockPatch(p, product, move));
    tx = tx.create(movementDoc(product, move, { type: 'SALE_EDIT', referenceType: 'INVOICE', referenceId: label, notes: delta > 0 ? `Invoice ${label} edited: ${delta} more sold` : `Invoice ${label} edited: ${-delta} put back`, userId: opts.user.id }));
  }
  for (const { back, out } of unitMoves) {
    for (const unit of back) tx = moveUnit(tx, unit, 'AVAILABLE', `Taken off invoice ${label}`, opts.user.id, { invoiceId: null, invoiceNumber: null });
    for (const unit of out) tx = moveUnit(tx, unit, 'SOLD', `Added to invoice ${label}`, opts.user.id, { invoiceId: String(invoice.id), invoiceNumber: label });
  }
  if (couponDropped) tx = tx.patch(String(coupon._id), (p: Patch) => p.set({ usedCount: ownCoupon!.usedCount, updatedAt: now }));
  if (customer) {
    tx = tx.patch(String(customer._id), (p: Patch) => p.set({
      totalPurchases: Math.max(0, roundMoney((Number(customer.totalPurchases) || 0) + totals.grandTotal - oldGrand)),
      balance: Math.max(0, roundMoney((Number(customer.balance) || 0) + balanceAmount - oldBalance)),
      loyaltyPoints: Math.max(0, (Number(customer.loyaltyPoints) || 0) + pointsFor(earned.rate, totals.grandTotal) - pointsFor(earned.rate, oldGrand) + pointsFreed),
      updatedAt: now,
    }));
  }
  try {
    await tx.commit();
  } catch (e: any) {
    if (e?.statusCode === 409) throw new InvoiceEditError('This bill was changed by someone else meanwhile. Reload it and try again.', 409);
    throw e;
  }
  return result;
}
