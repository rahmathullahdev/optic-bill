import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import type { Patch } from '@sanity/client';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { messageAboutBill } from '@/lib/messages/send';
import { deriveInvoiceStatus, invoiceBalance, roundMoney } from '@/lib/billing';

const schema = z.object({
  amount: z.coerce.number().int().positive(),
  paymentMethod: z.enum(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'CHEQUE']).default('CASH'),
  referenceNumber: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: 'Invalid payment payload' }, { status: 400 });
    const body = parsed.data;

    let invoice: any = await SanityStore.fetchOne('invoice', id);
    if (!invoice) { const matches = await SanityStore.fetchAll('invoice', 'invoiceNumber == $invoiceNumber', { invoiceNumber: id }); invoice = matches[0] || null; }
    if (!invoice) return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    if (['VOID', 'DRAFT'].includes(String(invoice.status))) {
      return NextResponse.json({ success: false, message: `Cannot add payment to ${invoice.status} invoice` }, { status: 409 });
    }

    const grandTotal = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount ?? 0);
    const paidAmount = Number(invoice.paidAmount ?? 0);
    const returnedAmount = Number(invoice.returnedAmount) || 0;
    const refundedAmount = Number(invoice.refundedAmount) || 0;
    const balanceAmount = invoiceBalance({ grandTotal, paidAmount, returnedAmount, refundedAmount });
    if (body.amount > balanceAmount) {
      return NextResponse.json({ success: false, message: 'Payment exceeds balance due' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const [{ branch }, customer] = await Promise.all([
      requestBranch(req),
      invoice.customerId ? SanityStore.fetchOne<any>('customer', String(invoice.customerId)) : Promise.resolve(null),
    ]);
    const at = branchTag(branch);
    const newPayment = {
      amount: body.amount,
      paymentMethod: body.paymentMethod,
      referenceNumber: body.referenceNumber || '',
      notes: body.notes || '',
      status: 'COMPLETED',
      ...at,
      date: now,
      recordedAt: now,
      recordedBy: authGuard.id,
    };

    const newPaidAmount = roundMoney(paidAmount + body.amount);
    const newBalanceAmount = invoiceBalance({ grandTotal, paidAmount: newPaidAmount, returnedAmount, refundedAmount });
    const newStatus = deriveInvoiceStatus(grandTotal - returnedAmount, newPaidAmount - refundedAmount);

    // The bill, the customer's dues and the payment record change together, in one request.
    const invoicePatch = {
      payments: [...(invoice.payments || []), newPayment],
      paidAmount: newPaidAmount,
      balanceAmount: newBalanceAmount,
      status: newStatus,
      updatedAt: now,
    };
    let tx = SanityStore.transaction().patch(String(invoice.id), (p: Patch) => p.set(invoicePatch));
    if (customer) {
      tx = tx.patch(customer.id, (p: Patch) => p.set({
        balance: roundMoney(Math.max(0, (Number(customer.balance) || 0) - body.amount)),
        lastVisit: now,
        updatedAt: now,
      }));
    }
    tx = tx.create(SanityStore.newDoc('payment', {
      direction: 'INFLOW',
      ...at,
      sourceType: 'INVOICE',
      sourceId: invoice.id,
      customerId: invoice.customerId,
      amount: body.amount,
      method: body.paymentMethod,
      referenceNumber: body.referenceNumber || '',
      status: 'COMPLETED',
      recordedAt: now,
      recordedBy: authGuard.id,
    }));
    await tx.commit();
    const updated = { ...invoice, ...invoicePatch };
    messageAboutBill('PAYMENT', String(invoice.id), { payment: { amount: body.amount, method: body.paymentMethod, at: now } });
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

