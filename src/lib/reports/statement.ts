import { everyBranch, type BranchOnly } from '@/lib/branches';
import { SanityStore } from '@/lib/sanity/db';
import { DateRange, invoicesInRange, invoiceTotal, loadInvoices } from '@/lib/reports';
import { cashByMethod, loadCashBook } from '@/lib/reports/cash-book';

/**
 * What was billed in a period, and every movement of money in it. The two
 * differ on purpose: a balance collected today may belong to an older bill.
 * Amounts in paise; `method` limits the money side to one payment method.
 */
export async function statementSummary(range: DateRange, method = 'ALL', only: BranchOnly = everyBranch) {
  const [allInvoices, cash, returns] = await Promise.all([loadInvoices(only), loadCashBook(range, only), SanityStore.fetchAllCached<any>('salesReturn')]);
  const invoices = invoicesInRange(allInvoices, range);
  const rangeReturns = returns.filter(only).filter((r) => { const d = new Date(r.returnDate || r.createdAt); return d >= range.start && d <= range.end; });
  const entries = method === 'ALL' ? cash : cash.filter((e) => e.method === method);
  const sum = (kind: string) => Math.abs(entries.filter((e) => e.kind === kind).reduce((s, e) => s + e.amount, 0));
  return {
    billed: { count: invoices.length, amount: invoices.reduce((s, i) => s + invoiceTotal(i), 0) },
    returns: { count: rangeReturns.length, amount: rangeReturns.reduce((s, r) => s + (Number(r.returnValue ?? r.refundAmount ?? r.totalAmount) || 0), 0) },
    received: sum('SALE'), refunded: sum('REFUND'), supplierPayments: sum('SUPPLIER'), expenses: sum('EXPENSE'),
    vouchers: entries.filter((e) => e.kind === 'VOUCHER').reduce((s, e) => s + e.amount, 0),
    net: entries.reduce((s, e) => s + e.amount, 0),
    byMethod: cashByMethod(cash),
    entries,
  };
}
