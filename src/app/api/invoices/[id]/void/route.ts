import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { messageAboutBill } from '@/lib/messages/send';
import { roundMoney } from '@/lib/billing';
import { billPoints, pointsFor } from '@/lib/offers/loyalty';
import { tracksInventory } from '@/lib/products/product-type';
import { branchContext } from '@/lib/branches';
import { linePieces, movementDoc, powerChange, stockPatch } from '@/lib/inventory/stock';
import type { PowerQty } from '@/lib/inventory/powers';
import type { Patch } from '@sanity/client';
import { findUnits, moveUnit } from '@/lib/inventory/units';

/** Powers of two return lines together. */
const addPowers = (a?: PowerQty, b?: PowerQty): PowerQty | undefined => {
  const out: PowerQty = { ...(a || {}) };
  for (const [k, q] of Object.entries(b || {})) out[k] = (out[k] || 0) + (Number(q) || 0);
  return Object.keys(out).length ? out : undefined;
};
/** Only the powers still out, never a negative count. */
const positive = (powers?: PowerQty): PowerQty | undefined => {
  const out: PowerQty = {};
  for (const [k, q] of Object.entries(powers || {})) if (q > 0) out[k] = q;
  return Object.keys(out).length ? out : undefined;
};

const voidSchema = z.object({
  reason: z.string().min(3).max(500).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;

    let reason: string | undefined;
    try {
      const parsed = voidSchema.safeParse(await req.json());
      reason = parsed.success ? parsed.data.reason : undefined;
    } catch {
      // An empty body is acceptable; the reason is simply omitted.
    }

    const invoice: any = await SanityStore.fetchOne('invoice', id);

    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    // Idempotency: this route previously restored stock on every call, so
    // voiding the same invoice twice (e.g. from both the list and the detail
    // page) silently doubled inventory.
    if (invoice.status === 'VOID') {
      return NextResponse.json({
        success: true,
        data: invoice,
        message: 'Invoice is already void',
      });
    }

    const invoiceId = String(invoice.id);
    const productIds = Array.from(new Set((invoice.items || []).map((i: any) => String(i.productId || '')).filter(Boolean))) as string[];

    // Everything the void needs, read in one burst; then one transaction puts stock, pieces,
    // the bill, its lab jobs and the customer right together, or nothing changes.
    const [returns, products, sold, jobs, customer, settings, { branch }] = await Promise.all([
      SanityStore.fetchAll<any>('salesReturn', 'invoiceId == $id', { id: invoiceId }),
      productIds.length ? SanityStore.fetchMany<any>('product', productIds) : Promise.resolve([] as any[]),
      findUnits('invoiceId == $id && status == "SOLD"', { id: invoiceId }),
      SanityStore.fetchAll<any>('labJob', 'invoiceId == $invoiceId && !(status in ["DELIVERED", "CANCELLED"])', { invoiceId }),
      invoice.customerId ? SanityStore.fetchOne<any>('customer', String(invoice.customerId)) : Promise.resolve(null),
      invoice.customerId ? SanityStore.fetchAll<any>('settings') : Promise.resolve([] as any[]),
      branchContext(invoice.branchId),
    ]);
    // What sales returns already brought back and refunded (Bug 25): the void covers only the rest, so a bill that
    // was returned in full can still be closed, and stock and money are never reversed twice.
    const broughtBack = new Map<string, { pieces: number; powers?: PowerQty }>();
    for (const r of returns) {
      for (const i of r.items || []) {
        const pid = String(i.productId || '');
        if (!pid) continue;
        const line = (invoice.items || []).find((l: any) => String(l.productId) === pid);
        const had = broughtBack.get(pid) || { pieces: 0 };
        broughtBack.set(pid, { pieces: had.pieces + linePieces({ quantity: i.quantity, unitFactor: line?.unitFactor }), powers: addPowers(had.powers, i.powers) });
      }
    }
    const returnedAmount = Number(invoice.returnedAmount) || 0;
    const refundedAmount = Number(invoice.refundedAmount) || 0;
    const pointsTakenBack = returns.reduce((n: number, r: any) => n + (Number(r.loyaltyPointsTakenBack) || 0), 0);
    const pointsGivenBack = returns.reduce((n: number, r: any) => n + (Number(r.loyaltyPointsGivenBack) || 0), 0);

    const now = new Date().toISOString();
    const number = invoice.invoiceNumber || id;
    let tx = SanityStore.transaction();
    for (const item of invoice.items || []) {
      if (!item.productId) continue;
      const pid = String(item.productId);
      const product = products.find((p: any) => p.id === pid || p._id === pid || p.sku === pid);
      if (!product || !tracksInventory(product)) continue;
      // Pieces (and powers) of this line a return has not already put back.
      const back = broughtBack.get(pid) || { pieces: 0 };
      const pieces = linePieces(item);
      const taken = Math.min(back.pieces, pieces);
      broughtBack.set(pid, { pieces: back.pieces - taken, powers: undefined });
      if (pieces - taken <= 0) continue;
      const powersLeft = taken > 0 ? positive(powerChange(back.powers, item.powers)) : item.powers;
      const move = { delta: pieces - taken, branch, powers: powerChange(undefined, powersLeft) };
      tx = tx.patch(product.id, (p: Patch) => stockPatch(p, product, move));
      tx = tx.create(movementDoc(product, move, { type: 'RETURN', referenceType: 'INVOICE', referenceId: number, notes: `Restored from voided invoice ${number}`, userId: authGuard.id }));
    }
    for (const unit of sold) tx = moveUnit(tx, unit, 'AVAILABLE', `Invoice ${number} voided`, authGuard.id, { invoiceId: null, invoiceNumber: null });

    const grandTotal = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount) || 0;
    const paidAmount = Number(invoice.paidAmount) || 0;
    const voidPatch = {
      status: 'VOID',
      voidedAt: now,
      voidedBy: authGuard.id,
      voidReason: reason,
      // Payments are marked refunded so the UI reflects reality instead of
      // claiming a void both restored stock and reversed the money.
      payments: (invoice.payments || []).map((p: any) => ({ ...p, status: 'REFUNDED', refundedAt: now, refundedBy: authGuard.id })),
      // Money a return already gave back is not refunded again.
      refundAmount: roundMoney(Math.max(0, paidAmount - refundedAmount)),
      updatedAt: now,
    };
    tx = tx.patch(invoiceId, (p: Patch) => p.set(voidPatch));
    // The jobs of a cancelled bill close; one already handed over stays delivered.
    for (const job of jobs) tx = tx.patch(String(job._id || job.id), (p: Patch) => p.set({ status: 'CANCELLED', cancelledAt: now, updatedAt: now }));
    // Reverse what checkout added to the customer: purchases, dues and loyalty points.
    if (customer) {
      const points = billPoints(invoice, settings[0]?.loyaltyBalances);
      tx = tx.patch(customer.id, (p: Patch) => p.set({
        // The returns took their own value off these already.
        totalPurchases: roundMoney(Math.max(0, (Number(customer.totalPurchases) || 0) - Math.max(0, grandTotal - returnedAmount))),
        balance: roundMoney(Math.max(0, (Number(customer.balance) || 0) - (Number(invoice.balanceAmount) || 0))),
        // Points earned on the bill go, points spent on it come back; less what the returns already did.
        loyaltyPoints: Math.max(0, (Number(customer.loyaltyPoints) || 0) - Math.max(0, pointsFor(points.rate, grandTotal) - pointsTakenBack) + Math.max(0, points.redeemed - pointsGivenBack)),
        updatedAt: now,
      }));
    }
    await tx.commit();
    const updated = { ...invoice, ...voidPatch };

    messageAboutBill('OWNER_VOID', String(invoice.id), { by: authGuard.fullName || authGuard.email, reason });
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}