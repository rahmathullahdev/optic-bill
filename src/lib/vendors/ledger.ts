import { SanityStore } from '@/lib/sanity/db';

export const VENDOR_PAYMENT_METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD'] as const;
export type VendorPaymentMethod = (typeof VENDOR_PAYMENT_METHODS)[number];
export const VENDOR_PAYMENT_METHOD_LABELS: Record<VendorPaymentMethod, string> = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', CHEQUE: 'Cheque', CARD: 'Card' };

export interface VendorLedgerRow {
  id: string;
  date: string;
  type: 'OPENING' | 'PURCHASE' | 'RETURN' | 'PAYMENT' | 'ADJUSTMENT';
  reference: string;
  description: string;
  /** What the shop owes more (purchase) — paise */
  credit: number;
  /** What reduces the amount owed (payment, return) — paise */
  debit: number;
  balance: number;
  purchaseId?: string;
}

export interface VendorLedgerSummary {
  opening: number;
  purchases: number;
  returns: number;
  payments: number;
  balance: number;
  lastPaymentAt: string | null;
  lastPurchaseAt: string | null;
}

export interface VendorLedger {
  rows: VendorLedgerRow[];
  summary: VendorLedgerSummary;
}

const num = (v: any) => Number(v) || 0;
const isLive = (p: any) => !['DRAFT', 'CANCELLED'].includes(String(p.status || 'COMPLETED').toUpperCase());

/**
 * Supplier account built from the documents themselves (purchases, purchase
 * returns, payments), so the balance never drifts from what was recorded.
 */
export async function vendorLedger(vendorId: string): Promise<VendorLedger> {
  const [vendor, purchases, returns, payments] = await Promise.all([
    SanityStore.fetchOne('vendor', vendorId),
    SanityStore.fetchAll('purchase', '(vendorId == $id || supplierId == $id)', { id: vendorId }),
    SanityStore.fetchAll('purchaseReturn', 'vendorId == $id', { id: vendorId }),
    SanityStore.fetchAll('vendorPayment', 'vendorId == $id', { id: vendorId }),
  ]);
  return buildLedger(vendor, purchases, returns, payments);
}

export function buildLedger(vendor: any, purchases: any[], returns: any[], payments: any[]): VendorLedger {
  const opening = num(vendor?.openingBalance);
  const rows: VendorLedgerRow[] = [];
  if (opening !== 0) {
    rows.push({ id: 'opening', date: vendor?.createdAt || vendor?._createdAt || new Date(0).toISOString(), type: 'OPENING', reference: '—', description: 'Opening balance', credit: opening > 0 ? opening : 0, debit: opening < 0 ? -opening : 0, balance: 0 });
  }
  for (const p of purchases.filter(isLive)) {
    rows.push({ id: String(p.id), date: p.purchaseDate || p.createdAt, type: 'PURCHASE', reference: p.billNumber || p.purchaseOrderNumber || String(p.id), description: `Purchase bill${p.challanNumber ? ` · challan ${p.challanNumber}` : ''}`, credit: num(p.netAmount ?? p.totalAmount), debit: 0, balance: 0, purchaseId: String(p.id) });
  }
  for (const r of returns) {
    rows.push({ id: String(r.id), date: r.createdAt, type: 'RETURN', reference: r.returnNumber || String(r.id), description: `Return against ${r.billNumber || r.purchaseOrderNumber || ''}${r.debitNoteNumber ? ` · DN ${r.debitNoteNumber}` : ''}`, credit: 0, debit: num(r.returnAmount), balance: 0, purchaseId: r.purchaseId ? String(r.purchaseId) : undefined });
  }
  for (const pay of payments) {
    rows.push({ id: String(pay.id), date: pay.paymentDate || pay.createdAt, type: 'PAYMENT', reference: pay.paymentNumber || String(pay.id), description: `${pay.method || 'CASH'}${pay.referenceNumber ? ` · ${pay.referenceNumber}` : ''}${pay.billNumber ? ` · bill ${pay.billNumber}` : ''}${pay.notes ? ` · ${pay.notes}` : ''}`, credit: 0, debit: num(pay.amount), balance: 0, purchaseId: pay.purchaseId ? String(pay.purchaseId) : undefined });
  }
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let bal = 0;
  for (const r of rows) {
    bal += r.credit - r.debit;
    r.balance = bal;
  }
  const sum = (t: VendorLedgerRow['type'], k: 'credit' | 'debit') => rows.filter((r) => r.type === t).reduce((s, r) => s + r[k], 0);
  const lastOf = (t: VendorLedgerRow['type']) => rows.filter((r) => r.type === t).map((r) => r.date).sort().pop() || null;
  return {
    rows: rows.reverse(),
    summary: { opening, purchases: sum('PURCHASE', 'credit'), returns: sum('RETURN', 'debit'), payments: sum('PAYMENT', 'debit'), balance: bal, lastPaymentAt: lastOf('PAYMENT'), lastPurchaseAt: lastOf('PURCHASE') },
  };
}

/** Payable balance for every supplier, in four reads. */
export async function vendorBalances(): Promise<Map<string, VendorLedgerSummary>> {
  const [vendors, purchases, returns, payments] = await Promise.all([
    SanityStore.fetchAll('vendor'),
    SanityStore.fetchAll('purchase'),
    SanityStore.fetchAll('purchaseReturn'),
    SanityStore.fetchAll('vendorPayment'),
  ]);
  const group = (rows: any[], key: (r: any) => string) => {
    const m = new Map<string, any[]>();
    for (const r of rows) {
      const k = key(r);
      if (!k) continue;
      m.set(k, [...(m.get(k) || []), r]);
    }
    return m;
  };
  const pByV = group(purchases, (p) => String(p.vendorId || p.supplierId || ''));
  const rByV = group(returns, (r) => String(r.vendorId || ''));
  const payByV = group(payments, (p) => String(p.vendorId || ''));
  const out = new Map<string, VendorLedgerSummary>();
  for (const v of vendors) {
    const id = String(v.id);
    out.set(id, buildLedger(v, pByV.get(id) || [], rByV.get(id) || [], payByV.get(id) || []).summary);
  }
  return out;
}
