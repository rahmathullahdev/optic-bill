import { everyBranch, type BranchOnly } from '@/lib/branches';
import { SanityStore } from '@/lib/sanity/db';
import type { DateRange } from '@/lib/reports';
import { isMoneyLedger } from '@/lib/accounts/groups';
import { loadLedgers, loadOwnVouchers, mergedLedger } from '@/lib/accounts/vouchers';
import { methodLedgerIds } from '@/lib/accounts/methods';

export interface CashEntry {
  at: string;
  kind: 'SALE' | 'REFUND' | 'SUPPLIER' | 'EXPENSE' | 'VOUCHER';
  method: string;
  /** Paise; positive is money in, negative is money out. */
  amount: number;
  reference: string;
  party: string;
  href: string | null;
  /** Customer or supplier on the other side. */
  partyId?: string | null;
  branchId?: string;
}

const when = (p: any) => p.recordedAt || p.paymentDate || p.date || p.createdAt;
const methodOf = (p: any) => String(p.paymentMethod || p.method || 'CASH').toUpperCase();

/**
 * Every movement of money in a period, dated by when it moved rather than by
 * the bill it belongs to, so a balance collected today counts today.
 *
 * Customer payments live in two places: on the bill (`invoice.payments`) and
 * as `payment` documents. Older bills have only the documents, checkout writes
 * only the bill, and a later balance payment writes both with one timestamp;
 * those doubles are counted once.
 */
export async function loadCashBook(range: DateRange, only: BranchOnly = everyBranch): Promise<CashEntry[]> {
  const [invoices, payments, supplierPayments, expenses, vouchers, ledgers, methods] = await Promise.all([
    SanityStore.fetchAll<any>('invoice', 'status != "DRAFT"'),
    SanityStore.fetchAll<any>('payment'),
    SanityStore.fetchAll<any>('vendorPayment'),
    SanityStore.fetchAll<any>('expense', 'defined(paidAt) && !defined(cancelledAt)'),
    loadOwnVouchers(), loadLedgers(), methodLedgerIds(),
  ]);
  const bare = (id: unknown) => String(id ?? '').replace(/^invoice\./, '');
  const invoiceOf = new Map(invoices.map((i) => [bare(i.id), i]));
  const entries: CashEntry[] = [];
  const seen = new Set<string>();
  const key = (invoiceId: unknown, p: any) => `${bare(invoiceId)}|${new Date(when(p)).getTime()}|${Number(p.amount) || 0}`;

  for (const inv of invoices) {
    const about = { reference: inv.invoiceNumber || inv.id, party: inv.customerName || 'Walk-in Customer', href: `/orders/${inv.id}`, partyId: inv.customerId || null };
    for (const p of inv.payments || []) {
      const amount = Number(p.amount) || 0;
      if (!amount) continue;
      const at = when(p) || inv.invoiceDate || inv.createdAt;
      seen.add(key(inv.id, p));
      const branchId = p.branchId || inv.branchId;
      entries.push({ at, kind: 'SALE', method: methodOf(p), amount, branchId, ...about });
      if (p.status === 'REFUNDED') entries.push({ at: p.refundedAt || inv.voidedAt || at, kind: 'REFUND', method: methodOf(p), amount: -amount, branchId, ...about });
    }
  }
  for (const p of payments) {
    const amount = Number(p.amount) || 0;
    const invoiceId = p.invoiceId || p.sourceId;
    if (!amount || seen.has(key(invoiceId, p))) continue;
    const inv = invoiceOf.get(bare(invoiceId));
    const about = { reference: p.invoiceNumber || inv?.invoiceNumber || p.referenceNumber || '', party: inv?.customerName || 'Walk-in Customer', href: inv ? `/orders/${inv.id}` : null, partyId: inv?.customerId || p.customerId || null };
    const out = amount < 0 || p.direction === 'OUTFLOW';
    entries.push({ at: when(p), kind: out ? 'REFUND' : 'SALE', method: methodOf(p), amount: out ? -Math.abs(amount) : amount, branchId: p.branchId || inv?.branchId, ...about });
  }
  for (const p of supplierPayments) {
    entries.push({ at: when(p), kind: 'SUPPLIER', method: methodOf(p), amount: -(Number(p.amount) || 0), reference: p.paymentNumber || '', party: p.vendorName || 'Supplier', href: p.vendorId ? `/vendors/${p.vendorId}` : null, partyId: p.vendorId || null, branchId: p.branchId });
  }
  for (const e of expenses) {
    entries.push({ at: e.paidAt, kind: 'EXPENSE', method: methodOf(e), amount: -(Number(e.totalAmount) || 0), reference: e.voucherNumber, party: e.purpose, href: `/expenses?search=${encodeURIComponent(e.voucherNumber)}`, branchId: e.branchId });
  }
  // Money moved by a voucher; opening balances are not a movement.
  for (const v of vouchers) {
    if (v.type === 'OPENING') continue;
    for (const line of v.lines) {
      const ledgerId = mergedLedger(ledgers, line.ledgerId);
      const ledger = ledgers.get(ledgerId);
      if (!ledger || !isMoneyLedger(ledger)) continue;
      const method = ledger.type === 'CASH' ? 'CASH' : Object.keys(methods).find((m) => mergedLedger(ledgers, methods[m]) === ledgerId && m !== 'CASH') || 'BANK_TRANSFER';
      const party = v.lines.filter((l) => l !== line).map((l) => ledgers.get(l.ledgerId)?.name).filter(Boolean).join(', ');
      entries.push({ at: v.date, kind: 'VOUCHER', method, amount: line.debit - line.credit, reference: v.number, party, href: `/accounts/vouchers?search=${encodeURIComponent(v.number)}`, branchId: v.branchId });
    }
  }
  return entries
    .filter(only)
    .filter((e) => { const d = new Date(e.at); return d >= range.start && d <= range.end; })
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

/** Money in, out and net per payment method. */
export function cashByMethod(entries: CashEntry[]): { method: string; in: number; out: number; net: number }[] {
  const byMethod = new Map<string, { method: string; in: number; out: number; net: number }>();
  for (const e of entries) {
    const row = byMethod.get(e.method) || { method: e.method, in: 0, out: 0, net: 0 };
    if (e.amount > 0) row.in += e.amount; else row.out -= e.amount;
    row.net += e.amount;
    byMethod.set(e.method, row);
  }
  return [...byMethod.values()].sort((a, b) => b.in - a.in);
}
