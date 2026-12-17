import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { cancelLabJobs } from '@/lib/lab-jobs/sync';
import { messageAboutBill } from '@/lib/messages/send';
import { roundMoney } from '@/lib/billing';
import { billPoints, pointsFor } from '@/lib/offers/loyalty';
import { tracksInventory } from '@/lib/products/product-type';
import { branchContext } from '@/lib/branches';
import { linePieces, movementDoc, powerChange, stockFields } from '@/lib/inventory/stock';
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

    // A return already put its items back and refunded them; voiding the whole
    // bill on top would do both a second time.
    if ((Number(invoice.returnedAmount) || 0) > 0 || (await SanityStore.findWhere('salesReturn', 'invoiceId == $id', { id: String(invoice.id) }))) {
      return NextResponse.json({ success: false, message: 'This bill already has a sales return. Return the remaining items instead of voiding it.' }, { status: 409 });
    }

    const { branch } = await branchContext(invoice.branchId);
    const number = invoice.invoiceNumber || id;
    for (const item of invoice.items || []) {
      if (!item.productId) continue;
      const product: any = await SanityStore.fetchOne('product', String(item.productId));
      if (!product || !tracksInventory(product)) continue;
      const move = { delta: linePieces(item), branch, powers: powerChange(undefined, item.powers) };
      await SanityStore.update('product', product.id, stockFields(product, move));
      await SanityStore.create('inventoryMovement', movementDoc(product, move, { type: 'RETURN', referenceType: 'INVOICE', referenceId: number, notes: `Restored from voided invoice ${number}`, userId: authGuard.id }));
    }
    const sold = await findUnits('invoiceId == $id && status == "SOLD"', { id: String(invoice.id) });
    if (sold.length) {
      let tx = SanityStore.transaction();
      for (const unit of sold) tx = moveUnit(tx, unit, 'AVAILABLE', `Invoice ${number} voided`, authGuard.id, { invoiceId: null, invoiceNumber: null });
      await tx.commit();
    }

    const grandTotal = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount) || 0;
    const paidAmount = Number(invoice.paidAmount) || 0;

    const updated = await SanityStore.update('invoice', id, {
      status: 'VOID',
      voidedAt: new Date().toISOString(),
      voidedBy: authGuard.id,
      voidReason: reason,
      // Payments are marked refunded so the UI reflects reality instead of
      // claiming a void both restored stock and reversed the money.
      payments: (invoice.payments || []).map((p: any) => ({
        ...p,
        status: 'REFUNDED',
        refundedAt: new Date().toISOString(),
        refundedBy: authGuard.id,
      })),
      refundAmount: paidAmount,
    });

    await cancelLabJobs(String(invoice.id));

    // Reverse what checkout added to the customer: purchases, dues and loyalty points.
    if (invoice.customerId) {
      const [customer, settings] = await Promise.all([SanityStore.fetchOne<any>('customer', String(invoice.customerId)), SanityStore.fetchAll<any>('settings')]);
      const points = billPoints(invoice, settings[0]?.loyaltyBalances);
      if (customer) {
        await SanityStore.update('customer', customer.id, {
          totalPurchases: roundMoney(
            Math.max(0, (Number(customer.totalPurchases) || 0) - grandTotal)
          ),
          balance: roundMoney(Math.max(0, (Number(customer.balance) || 0) - (Number(invoice.balanceAmount) || 0))),
          // Points earned on the bill go, points spent on it come back.
          loyaltyPoints: Math.max(0, (Number(customer.loyaltyPoints) || 0) - pointsFor(points.rate, grandTotal) + points.redeemed),
        });
      }
    }

    messageAboutBill('OWNER_VOID', String(invoice.id), { by: authGuard.fullName || authGuard.email, reason });
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}