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
import type { Patch } from '@sanity/client';
import { findUnits, moveUnit } from '@/lib/inventory/units';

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
    const [priorReturn, products, sold, jobs, customer, settings, { branch }] = await Promise.all([
      (Number(invoice.returnedAmount) || 0) > 0 ? Promise.resolve(true) : SanityStore.findWhere('salesReturn', 'invoiceId == $id', { id: invoiceId }),
      productIds.length ? SanityStore.fetchMany<any>('product', productIds) : Promise.resolve([] as any[]),
      findUnits('invoiceId == $id && status == "SOLD"', { id: invoiceId }),
      SanityStore.fetchAll<any>('labJob', 'invoiceId == $invoiceId && !(status in ["DELIVERED", "CANCELLED"])', { invoiceId }),
      invoice.customerId ? SanityStore.fetchOne<any>('customer', String(invoice.customerId)) : Promise.resolve(null),
      invoice.customerId ? SanityStore.fetchAll<any>('settings') : Promise.resolve([] as any[]),
      branchContext(invoice.branchId),
    ]);
    // A return already put its items back and refunded them; voiding the whole
    // bill on top would do both a second time.
    if (priorReturn) {
      return NextResponse.json({ success: false, message: 'This bill already has a sales return. Return the remaining items instead of voiding it.' }, { status: 409 });
    }

    const now = new Date().toISOString();
    const number = invoice.invoiceNumber || id;
    let tx = SanityStore.transaction();
    for (const item of invoice.items || []) {
      if (!item.productId) continue;
      const pid = String(item.productId);
      const product = products.find((p: any) => p.id === pid || p._id === pid || p.sku === pid);
      if (!product || !tracksInventory(product)) continue;
      const move = { delta: linePieces(item), branch, powers: powerChange(undefined, item.powers) };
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
      refundAmount: paidAmount,
      updatedAt: now,
    };
    tx = tx.patch(invoiceId, (p: Patch) => p.set(voidPatch));
    // The jobs of a cancelled bill close; one already handed over stays delivered.
    for (const job of jobs) tx = tx.patch(String(job._id || job.id), (p: Patch) => p.set({ status: 'CANCELLED', cancelledAt: now, updatedAt: now }));
    // Reverse what checkout added to the customer: purchases, dues and loyalty points.
    if (customer) {
      const points = billPoints(invoice, settings[0]?.loyaltyBalances);
      tx = tx.patch(customer.id, (p: Patch) => p.set({
        totalPurchases: roundMoney(Math.max(0, (Number(customer.totalPurchases) || 0) - grandTotal)),
        balance: roundMoney(Math.max(0, (Number(customer.balance) || 0) - (Number(invoice.balanceAmount) || 0))),
        // Points earned on the bill go, points spent on it come back.
        loyaltyPoints: Math.max(0, (Number(customer.loyaltyPoints) || 0) - pointsFor(points.rate, grandTotal) + points.redeemed),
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