import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { vendorLedger } from '@/lib/vendors/ledger';

/** GET /api/vendors/:id/ledger — purchases, returns and payments with a running payable balance. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;
  try {
    const { id } = await params;
    const ledger = await vendorLedger(id);
    return NextResponse.json({ success: true, data: ledger });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
