import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { closingStockSummary } from '@/lib/reports/ledgers';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const data = await closingStockSummary(await reportBranch(req));
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
