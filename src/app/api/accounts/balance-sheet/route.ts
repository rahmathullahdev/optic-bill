import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange } from '@/lib/reports';
import { balanceSheet, loadBooks } from '@/lib/accounts/books';

/** GET /api/accounts/balance-sheet?endDate: balance sheet and trial balance of the whole shop at the end of that day. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    return NextResponse.json({ success: true, data: balanceSheet(await loadBooks(), parseRange(req.url).end) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
