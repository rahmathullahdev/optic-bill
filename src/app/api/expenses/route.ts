import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { expenseFields, expenseSchema, type Expense } from '@/lib/expenses';

/** GET /api/expenses?search&type&status&method&from&to: newest first, with totals of what is listed. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const get = (k: string) => (searchParams.get(k) || '').trim();
    const filters = ['!defined(cancelledAt)'];
    const params: Record<string, string> = {};
    for (const key of ['type', 'status', 'method']) {
      if (get(key) && get(key) !== 'all') { filters.push(`${key} == $${key}`); params[key] = get(key); }
    }
    if (get('from')) { filters.push('expenseDate >= $from'); params.from = new Date(`${get('from')}T00:00:00+05:30`).toISOString(); }
    if (get('to')) { filters.push('expenseDate <= $to'); params.to = new Date(`${get('to')}T23:59:59.999+05:30`).toISOString(); }
    if (get('search')) {
      filters.push('(voucherNumber match $q || purpose match $q || vendorName match $q || billNumber match $q || remark match $q)');
      params.q = `*${get('search')}*`;
    }
    const rows = await SanityStore.fetchAll<Expense>('expense', filters.join(' && '), params);
    rows.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt));
    const total = (list: Expense[]) => list.reduce((s, e) => s + e.totalAmount, 0);
    return NextResponse.json({
      success: true, data: rows,
      meta: { total: total(rows), paid: total(rows.filter((e) => e.status === 'PAID')), pending: total(rows.filter((e) => e.status === 'PENDING')), gst: rows.reduce((s, e) => s + e.taxAmount, 0) },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = expenseSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const voucherNumber = await nextDocumentNumber('expense', 'VN', 1000);
    const expense = await SanityStore.create('expense', { voucherNumber, ...branchTag((await requestBranch(req)).branch), ...expenseFields(parsed.data), createdBy: auth.id, createdByName: auth.fullName || auth.email });
    return NextResponse.json({ success: true, data: expense });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
