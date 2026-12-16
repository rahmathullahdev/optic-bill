import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { confirmSale } from '@/lib/invoices/confirm';

/** POST /api/invoices/:id/confirm: turns a booked order into a sale with a bill number. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const sale = await confirmSale((await params).id, auth.id);
    if (!sale) return NextResponse.json({ success: false, message: 'This is not an open order' }, { status: 409 });
    return NextResponse.json({ success: true, data: sale });
  } catch (error: any) {
    const clash = Number(error?.statusCode) === 409;
    return NextResponse.json({ success: false, message: clash ? 'Someone else just changed this order. Reload and try again.' : error.message }, { status: clash ? 409 : 500 });
  }
}
