import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  try {
    const { id } = await params;
    const payment: any = await SanityStore.fetchOne('payment', id);
    if (!payment) return NextResponse.json({ success: false, message: 'Payment not found' }, { status: 404 });
    let customer = null;
    if (payment.customerId) customer = await SanityStore.fetchOne('customer', String(payment.customerId));
    return NextResponse.json({ success: true, data: { ...payment, customer } });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}
