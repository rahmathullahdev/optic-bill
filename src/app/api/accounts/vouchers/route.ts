import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, reportBranch, requestBranch } from '@/lib/branches';
import { pagedMeta, parsePaging } from '@/lib/api/paging';
import { parseRange } from '@/lib/reports';
import { loadBooks } from '@/lib/accounts/books';
import { loadLedgers, voucherDate, voucherProblem, voucherSchema } from '@/lib/accounts/vouchers';

/** GET /api/accounts/vouchers?startDate&endDate&type&own&search&page&limit: newest first, with ledger names. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const params = new URL(req.url).searchParams;
    const [books, { only }] = await Promise.all([loadBooks(), reportBranch(req)]);
    const type = params.get('type') || 'all', search = (params.get('search') || '').trim().toLowerCase();
    const range = params.get('startDate') || params.get('endDate') ? parseRange(req.url) : null;
    const rows = books.vouchers
      .filter(only)
      .filter((v) => type === 'all' || v.type === type)
      .filter((v) => params.get('own') !== '1' || v.own)
      .filter((v) => !range || (v.date >= range.start.toISOString() && v.date <= range.end.toISOString()))
      .map((v) => ({ ...v, lines: v.lines.map((l) => ({ ...l, ledger: books.ledgers.get(l.ledgerId)?.name || 'Deleted ledger' })) }))
      .filter((v) => !search || [v.number, v.narration, ...v.lines.map((l) => l.ledger)].some((t) => String(t).toLowerCase().includes(search)))
      .reverse();
    const paging = parsePaging(params);
    const total = rows.reduce((s, v) => s + v.lines.reduce((t, l) => t + l.debit, 0), 0);
    return NextResponse.json({ success: true, data: rows.slice(paging.page * paging.limit, (paging.page + 1) * paging.limit), meta: { ...pagedMeta(rows.length, paging), amount: total } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = voucherSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const problem = voucherProblem(parsed.data, await loadLedgers());
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });
    const number = await nextDocumentNumber('voucher', 'AV', 1000);
    const voucher = await SanityStore.create('voucher', { number, ...parsed.data, date: voucherDate(parsed.data.date), ...branchTag((await requestBranch(req)).branch), createdBy: auth.id, createdByName: auth.fullName || auth.email });
    return NextResponse.json({ success: true, data: voucher });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
