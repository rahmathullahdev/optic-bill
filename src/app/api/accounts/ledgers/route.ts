import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { reportBranch } from '@/lib/branches';
import { balances, loadBooks } from '@/lib/accounts/books';
import { ledgerSchema, loadLedgers } from '@/lib/accounts/vouchers';
import { ledgerProblem } from '@/lib/accounts/ledger-rules';

/** GET /api/accounts/ledgers: every ledger with its balance today (debit less credit, paise). */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const [books, { only }] = await Promise.all([loadBooks(), reportBranch(req)]);
    const net = balances(books, undefined, only);
    const rows = [...books.ledgers.values()].map((l) => ({ ...l, balance: net.get(l.id) || 0 }));
    for (const g of rows.filter((l) => l.isGroup)) g.balance = rows.filter((l) => l.parentId === g.id).reduce((s, l) => s + l.balance, 0);
    rows.sort((a, b) => a.name.localeCompare(b.name));
    return NextResponse.json({ success: true, data: rows });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = ledgerSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const problem = ledgerProblem(parsed.data, await loadLedgers());
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 409 });
    const ledger = await SanityStore.create('ledgerAccount', { ...parsed.data, createdBy: auth.id });
    return NextResponse.json({ success: true, data: ledger });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
