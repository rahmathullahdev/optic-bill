import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { reportBranch } from '@/lib/branches';
import { parseRange } from '@/lib/reports';
import { ledgerStatement, loadBooks } from '@/lib/accounts/books';

/** GET /api/accounts/statement?ledgerId&startDate&endDate */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const [books, { only }] = await Promise.all([loadBooks(), reportBranch(req)]);
    const ledger = books.ledgers.get(new URL(req.url).searchParams.get('ledgerId') || '');
    if (!ledger) return NextResponse.json({ success: false, message: 'Ledger not found' }, { status: 404 });
    const { start, end } = parseRange(req.url);
    return NextResponse.json({ success: true, data: { ledger, ...ledgerStatement(books, ledger.id, start, end, only) } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
