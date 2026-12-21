import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { paymentOnBill } from '@/lib/payments/customer-payments';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  try {
    const { id } = await params;
    const payment: any = id.includes('~') ? paymentOnBill(await SanityStore.fetchOne('invoice', id.slice(0, id.lastIndexOf('~'))), id) : await SanityStore.fetchOne('payment', id);
    if (!payment) return NextResponse.json({ success: false, message: 'Payment not found' }, { status: 404 });
    // The customer, and the staff name for "Recorded by" (the record keeps only the user's id), together.
    const [customer, by]: [any, any] = await Promise.all([
      payment.customerId ? SanityStore.fetchOne('customer', String(payment.customerId)) : null,
      payment.recordedBy || payment.createdBy ? SanityStore.fetchOne('user', String(payment.recordedBy || payment.createdBy)).catch(() => null) : null,
    ]);
    return NextResponse.json({ success: true, data: { ...payment, customer, recordedByName: by ? by.fullName || by.name || by.email : null } });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}
