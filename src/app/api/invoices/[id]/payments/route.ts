import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    const invoice = await SanityStore.fetchOne('invoice', id);
    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    const newPayment = {
      amount: Number(body.amount || 0),
      paymentMethod: body.paymentMethod || 'CASH',
      referenceNumber: body.referenceNumber || '',
      date: new Date().toISOString(),
    };

    const updatedPayments = [...(invoice.payments || []), newPayment];
    const newPaidAmount = (invoice.paidAmount || 0) + newPayment.amount;
    const newBalanceAmount = Math.max(0, (invoice.finalAmount || invoice.totalAmount || 0) - newPaidAmount);
    const newStatus = newBalanceAmount === 0 ? 'PAID' : (newPaidAmount > 0 ? 'PARTIAL' : 'PENDING');

    const updated = await SanityStore.update('invoice', id, {
      payments: updatedPayments,
      paidAmount: newPaidAmount,
      balanceAmount: newBalanceAmount,
      status: newStatus,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
