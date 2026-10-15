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

    const paymentAmount = Number(body.amount || 0);
    const newPayment = {
      amount: paymentAmount,
      paymentMethod: body.paymentMethod || 'CASH',
      referenceNumber: body.referenceNumber || '',
      date: new Date().toISOString(),
      recordedBy: authGuard.id,
    };

    const totalInvoiceAmount = Number(invoice.grandTotal || invoice.finalAmount || invoice.totalAmount || 0);
    const currentPaid = Number(invoice.paidAmount || 0);
    const newPaidAmount = currentPaid + paymentAmount;
    const newBalanceAmount = Math.max(0, totalInvoiceAmount - newPaidAmount);
    const newStatus = newBalanceAmount === 0 ? 'PAID' : (newPaidAmount > 0 ? 'PARTIAL' : 'PENDING');

    const updatedPayments = [...(invoice.payments || []), newPayment];

    const updated = await SanityStore.update('invoice', id, {
      payments: updatedPayments,
      paidAmount: newPaidAmount,
      balanceAmount: newBalanceAmount,
      status: newStatus,
    });

    // Synchronize customer outstanding balance
    if (invoice.customerId) {
      const customer: any = await SanityStore.fetchOne('customer', String(invoice.customerId));
      if (customer) {
        const currentCustBalance = Number(customer.balance || 0);
        const updatedCustBalance = Math.max(0, currentCustBalance - paymentAmount);
        await SanityStore.update('customer', customer.id, {
          balance: Math.round(updatedCustBalance * 100) / 100,
        });
      }
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
