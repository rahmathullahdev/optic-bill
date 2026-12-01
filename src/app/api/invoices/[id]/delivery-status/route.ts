import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST', 'CASHIER']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const deliveryStatus = String(body.deliveryStatus || '').toUpperCase();
    if (!['PENDING', 'READY', 'DELIVERED'].includes(deliveryStatus)) {
      return NextResponse.json({ success: false, message: 'Invalid delivery status' }, { status: 400 });
    }
    const patch: any = { deliveryStatus };
    if (deliveryStatus === 'DELIVERED') patch.deliveredAt = new Date().toISOString();
    const updated = await SanityStore.update('invoice', id, patch);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
