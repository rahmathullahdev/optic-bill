import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange, invoicesInRange, loadInvoices, invoiceTotal } from '@/lib/reports';
import { cashByMethod, loadCashBook } from '@/lib/reports/cash-book';

/**
 * GET /api/reports/daily-statement?startDate&endDate&method (or ?date=)
 * What was billed in the period, and every movement of money in it. The two
 * differ on purpose: a balance collected today may belong to an older bill.
 * Amounts in paise.
 */
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  try {
    const range = parseRange(req.url);
    const method = (new URL(req.url).searchParams.get('method') || 'all').toUpperCase();
    const [allInvoices, cash, returns] = await Promise.all([
      loadInvoices(),
      loadCashBook(range),
      SanityStore.fetchAll<any>('salesReturn'),
    ]);
    const invoices = invoicesInRange(allInvoices, range);
    const rangeReturns = returns.filter((r) => { const d = new Date(r.returnDate || r.createdAt); return d >= range.start && d <= range.end; });
    const entries = method === 'ALL' ? cash : cash.filter((e) => e.method === method);
    const sum = (kind: string) => Math.abs(entries.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0));
    return NextResponse.json({
      success: true,
      data: {
        billed: { count: invoices.length, amount: invoices.reduce((s, i) => s + invoiceTotal(i), 0) },
        returns: { count: rangeReturns.length, amount: rangeReturns.reduce((s, r) => s + (Number(r.returnValue ?? r.refundAmount ?? r.totalAmount) || 0), 0) },
        received: sum('SALE'), refunded: sum('REFUND'), supplierPayments: sum('SUPPLIER'), expenses: sum('EXPENSE'),
        net: entries.reduce((s, e) => s + e.amount, 0),
        byMethod: cashByMethod(cash),
        entries,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
