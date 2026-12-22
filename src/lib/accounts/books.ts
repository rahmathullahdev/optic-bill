import { everyBranch, type BranchOnly } from '@/lib/branches';
import { SanityStore } from '@/lib/sanity/db';
import { invoiceDate, invoiceTotal, isRevenueBearing, loadInvoices } from '@/lib/reports';
import { loadCashBook } from '@/lib/reports/cash-book';
import { billCosting, closingStockSummary, loadPurchases, lossDamageSummary, num, purchaseDate, purchaseTaxable, purchaseReturnValue, salesReturnValues } from '@/lib/reports/ledgers';
import { LEDGER_TYPES, natureOf, type Ledger, type LedgerType, type SystemLedgerId, type Voucher, type VoucherLine } from '@/lib/accounts/groups';
import { expenseLedgerId, loadLedgers, loadOwnVouchers, mergedLedger } from '@/lib/accounts/vouchers';
import { methodLedgerIds } from '@/lib/accounts/methods';
import { writeVersion } from '@/lib/server/write-signal';

/**
 * The shop's books in double entry, worked out from the bills, payments and
 * expenses themselves plus the vouchers entered by hand. Nothing is copied
 * into a second place, so the books cannot drift from the records.
 *
 * Stock is perpetual: a purchase adds to it, a sale takes its cost out. Stock
 * that came in without a purchase bill (opening stock, counts, cost changes)
 * is the difference to what is on the shelf, and is booked against capital so
 * the balance sheet shows the real stock value.
 */
export interface Books { ledgers: Map<string, Ledger>; vouchers: Voucher[] }

const ALL_TIME = { start: new Date(0), end: new Date('9999-12-31'), days: [], label: 'all' };
const bare = (id: unknown) => String(id ?? '').replace(/^[a-zA-Z]+\./, '');
const iso = (raw: unknown) => { const d = new Date(String(raw)); return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString(); };

/** Books built this long ago are still served, unless this instance has written to the database since (lib/server/write-signal). */
const BOOKS_TTL_MS = 60_000;
let cachedBooks: { version: number; at: number; promise: Promise<Books> } | null = null;

/**
 * The books, built from everything in the database: sixteen queries, half a second or more even in parallel, and
 * every accounts page asks for them. Kept for a minute per server instance and dropped at once after a write here;
 * a write by another instance shows within the minute. Callers must not change what they get.
 */
export function loadBooks(): Promise<Books> {
  const version = writeVersion();
  if (cachedBooks && cachedBooks.version === version && Date.now() - cachedBooks.at < BOOKS_TTL_MS) return cachedBooks.promise;
  const entry = { version, at: Date.now(), promise: buildBooks() };
  cachedBooks = entry;
  entry.promise.catch(() => { if (cachedBooks === entry) cachedBooks = null; });
  return entry.promise;
}

async function buildBooks(): Promise<Books> {
  const [ledgers, own, methods, invoices, purchases, salesReturns, purchaseReturns, expenses, cash, writeOffs, products, legacyItems, customers, vendors, stock, orders] = await Promise.all([
    loadLedgers(), loadOwnVouchers(), methodLedgerIds(), loadInvoices(), loadPurchases(),
    SanityStore.fetchAllCached<any>('salesReturn'), SanityStore.fetchAllCached<any>('purchaseReturn'), SanityStore.fetchAllCached<any>('expense', '!defined(cancelledAt)'),
    loadCashBook(ALL_TIME), lossDamageSummary(ALL_TIME), SanityStore.fetchAllCached<any>('product'), SanityStore.fetchAllCached<any>('invoiceItem'),
    SanityStore.fetchAllCached<any>('customer'), SanityStore.fetchAllCached<any>('vendor'), closingStockSummary(),
    SanityStore.fetchAllCached<any>('invoice').then((rows) => rows.filter((i) => i.saleStage === 'ORDER')),
  ]);
  const vouchers: Voucher[] = [];
  const customerName = new Map(customers.map((c) => [bare(c.id), c.fullName || c.name || c.phone]));
  const vendorName = new Map(vendors.map((v) => [bare(v.id), v.name || v.companyName]));

  const party = (kind: 'customer' | 'supplier', id: unknown, fallback: string) => {
    const key = bare(id) || 'other';
    const ledgerId = `${kind}:${key}`;
    if (!ledgers.has(ledgerId)) {
      const name = (kind === 'customer' ? customerName : vendorName).get(key) || (id ? fallback : kind === 'customer' ? 'Walk-in customers' : 'Other suppliers');
      ledgers.set(ledgerId, { id: ledgerId, name, type: kind === 'customer' ? 'DEBTOR' : 'CREDITOR', own: false });
    }
    return ledgerId;
  };
  const sys = (id: SystemLedgerId): string => id;
  /** Adds a voucher from signed amounts: positive is a debit, negative a credit. Lines must add up to zero. */
  const post = (head: Omit<Voucher, 'lines' | 'own' | 'narration'> & { narration?: string }, amounts: [string, number][]) => {
    const net = new Map<string, number>();
    for (const [ledgerId, amount] of amounts) net.set(mergedLedger(ledgers, ledgerId), (net.get(mergedLedger(ledgers, ledgerId)) || 0) + amount);
    const lines: VoucherLine[] = [...net].filter(([, a]) => a).map(([ledgerId, a]) => ({ ledgerId, debit: Math.max(0, a), credit: Math.max(0, -a) }));
    if (lines.length) vouchers.push({ narration: '', own: false, ...head, date: iso(head.date), lines });
  };

  const { goodsCost, returnCost, linesOf } = billCosting(products, legacyItems);
  const returnValues = salesReturnValues(salesReturns, invoices, linesOf);
  const invoiceById = new Map(invoices.map((i) => [bare(i.id), i]));

  for (const inv of invoices.filter(isRevenueBearing)) {
    const total = invoiceTotal(inv);
    const tax = Math.round(num(inv.taxTotal ?? inv.taxAmount));
    const cost = Math.round(goodsCost(inv));
    post(
      { id: `sale:${inv.id}`, number: inv.invoiceNumber || String(inv.id), type: 'SALES', date: invoiceDate(inv)?.toISOString() || '', href: `/orders/${inv.id}`, branchId: inv.branchId, branchName: inv.branchName },
      [[party('customer', inv.customerId, inv.customerName || 'Customer'), total], [sys('sales'), tax - total], [sys('output-gst'), -tax], [sys('goods-cost'), cost], [sys('stock'), -cost]],
    );
  }
  // Goods of a booked order have left the shelf but are not sold until the sale is confirmed.
  for (const o of orders.filter(isRevenueBearing)) {
    const cost = Math.round(goodsCost(o));
    post({ id: `order:${o.id}`, number: o.invoiceNumber, type: 'JOURNAL', date: o.createdAt, narration: 'Goods kept for an order', href: `/orders/${o.id}`, branchId: o.branchId, branchName: o.branchName }, [[sys('order-goods'), cost], [sys('stock'), -cost]]);
  }
  for (const r of salesReturns) {
    const inv = invoiceById.get(bare(r.invoiceId));
    // A voided bill is already out of sales altogether.
    if (inv && !isRevenueBearing(inv)) continue;
    const { total: value, tax: exact } = returnValues.get(String(r.id))!;
    const tax = Math.round(exact);
    const cost = Math.round(returnCost(r, inv));
    post(
      { id: `return:${r.id}`, number: r.returnNumber || String(r.id), type: 'SALES', date: r.returnDate || r.createdAt, narration: `Sales return${r.invoiceNumber ? ` against ${r.invoiceNumber}` : ''}`, href: '/sales/returns', branchId: r.branchId, branchName: r.branchName },
      [[party('customer', r.customerId || inv?.customerId, r.customerName || 'Customer'), -value], [sys('sales-returns'), value - tax], [sys('output-gst'), tax], [sys('goods-cost'), -cost], [sys('stock'), cost]],
    );
  }
  for (const p of purchases) {
    const net = Math.round(num(p.netAmount ?? p.totalAmount)), tax = Math.round(num(p.taxTotal)), goods = Math.round(purchaseTaxable(p));
    post(
      { id: `purchase:${p.id}`, number: p.purchaseOrderNumber || p.billNumber || String(p.id), type: 'PURCHASE', date: purchaseDate(p)?.toISOString() || '', narration: p.billNumber ? `Supplier bill ${p.billNumber}` : '', href: '/purchases', branchId: p.branchId, branchName: p.branchName },
      [[party('supplier', p.vendorId || p.supplierId, p.vendorName || 'Supplier'), -net], [ledgers.has(p.taxLedgerId) ? p.taxLedgerId : sys('input-gst'), tax], [sys('stock'), goods], [sys('purchase-charges'), net - tax - goods]],
    );
  }
  const purchaseById = new Map(purchases.map((p) => [bare(p.id), p]));
  for (const r of purchaseReturns) {
    const { taxable, tax, total } = purchaseReturnValue(r);
    const taxLedger = purchaseById.get(bare(r.purchaseId))?.taxLedgerId;
    post(
      { id: `purchase-return:${r.id}`, number: r.returnNumber || String(r.id), type: 'PURCHASE', date: r.createdAt, narration: `Purchase return${r.billNumber ? ` against ${r.billNumber}` : ''}`, href: '/purchases/returns', branchId: r.branchId, branchName: r.branchName },
      [[party('supplier', r.vendorId, r.vendorName || 'Supplier'), total], [ledgers.has(taxLedger) ? taxLedger : sys('input-gst'), -tax], [sys('stock'), -taxable]],
    );
  }
  for (const v of vendors) {
    const opening = num(v.openingBalance);
    if (opening) post({ id: `supplier-opening:${v.id}`, number: 'Opening', type: 'OPENING', date: v.createdAt || v._createdAt, href: `/vendors/${v.id}` }, [[party('supplier', v.id, 'Supplier'), -opening], [sys('opening-balances'), opening]]);
  }
  for (const e of expenses) {
    post(
      { id: `expense:${e.id}`, number: e.voucherNumber, type: 'EXPENSE', date: e.expenseDate, narration: [e.vendorName, e.billNumber, e.remark].filter(Boolean).join(' · '), href: `/expenses?search=${encodeURIComponent(e.voucherNumber)}`, branchId: e.branchId, branchName: e.branchName },
      [[expenseLedgerId(e.purpose), num(e.amount)], [sys('input-gst'), num(e.totalAmount) - num(e.amount)], [sys('expenses-payable'), -num(e.totalAmount)]],
    );
  }
  cash.forEach((c, i) => {
    if (c.kind === 'VOUCHER') return;
    const other = c.kind === 'EXPENSE' ? sys('expenses-payable') : party(c.kind === 'SUPPLIER' ? 'supplier' : 'customer', c.partyId, c.party);
    post(
      { id: `money:${i}`, number: c.reference, type: c.amount > 0 ? 'RECEIPT' : 'PAYMENT', date: c.at, narration: c.kind === 'REFUND' ? 'Refund' : '', href: c.href, branchId: c.branchId },
      [[methods[c.method] || 'bank', c.amount], [other, -c.amount]],
    );
  });
  for (const w of writeOffs.rows) {
    post({ id: `write-off:${w.id}`, number: 'Stock', type: 'JOURNAL', date: w.date, narration: `${w.quantity} × ${w.productName} (${w.reason})`, href: `/products/${w.productId}`, branchId: w.branchId }, [[sys('write-offs'), w.value], [sys('stock'), -w.value]]);
  }
  for (const v of own) vouchers.push({ ...v, lines: v.lines.map((l) => ({ ...l, ledgerId: mergedLedger(ledgers, l.ledgerId) })) });

  const booked = vouchers.reduce((s, v) => s + v.lines.reduce((t, l) => t + (l.ledgerId === 'stock' ? l.debit - l.credit : 0), 0), 0);
  const first = vouchers.reduce((d, v) => (v.date < d ? v.date : d), new Date().toISOString());
  const gap = stock.totals.costValue - booked;
  post({ id: 'stock-opening', number: 'Opening', type: 'OPENING', date: first, narration: 'Stock put in without a purchase bill, counts and cost changes', href: '/reports?tab=closing-stock' }, [[sys('stock'), gap], [sys('stock-opening'), -gap]]);

  vouchers.sort((a, b) => a.date.localeCompare(b.date));
  return { ledgers, vouchers };
}

/** Debit less credit per ledger, up to and including a moment. */
export function balances(books: Books, until?: Date, only: BranchOnly = everyBranch): Map<string, number> {
  const end = until?.toISOString() || '9999';
  const net = new Map<string, number>();
  for (const v of books.vouchers) {
    if (v.date > end || !only(v)) continue;
    for (const l of v.lines) net.set(l.ledgerId, (net.get(l.ledgerId) || 0) + l.debit - l.credit);
  }
  return net;
}

export interface StatementRow { id: string; date: string; number: string; type: Voucher['type']; particulars: string; narration: string; href: string | null; debit: number; credit: number; balance: number }

/** One ledger's entries in a period with a running balance. A group shows everything under it. */
export function ledgerStatement(books: Books, ledgerId: string, start: Date, end: Date, only: BranchOnly = everyBranch) {
  const ids = new Set([ledgerId, ...[...books.ledgers.values()].filter((l) => l.parentId === ledgerId).map((l) => l.id)]);
  const from = start.toISOString(), to = end.toISOString();
  let opening = 0, debit = 0, credit = 0, balance = 0;
  const rows: StatementRow[] = [];
  for (const v of books.vouchers) {
    if (v.date > to || !only(v)) continue;
    const mine = v.lines.filter((l) => ids.has(l.ledgerId));
    if (!mine.length) continue;
    const net = mine.reduce((s, l) => s + l.debit - l.credit, 0);
    if (v.date < from) { opening += net; continue; }
    if (!net) continue;
    balance += net;
    debit += Math.max(0, net); credit += Math.max(0, -net);
    // The other side of the entry: what the money was for, not every line of the voucher.
    const others = v.lines.filter((l) => !ids.has(l.ledgerId) && (net > 0 ? l.credit > 0 : l.debit > 0)).map((l) => books.ledgers.get(l.ledgerId)?.name);
    rows.push({ id: v.id, date: v.date, number: v.number, type: v.type, particulars: others.join(', '), narration: v.narration, href: v.href, debit: Math.max(0, net), credit: Math.max(0, -net), balance });
  }
  for (const r of rows) r.balance += opening;
  return { opening, debit, credit, closing: opening + balance, rows };
}

interface SheetGroup { type: LedgerType; label: string; amount: number; ledgers: { id: string; name: string; amount: number }[] }

/** Trial balance and balance sheet as they stood at the end of a day, for the whole shop. */
export function balanceSheet(books: Books, until: Date) {
  const net = balances(books, until);
  const groups = new Map<LedgerType, SheetGroup>();
  // Customers who paid ahead and suppliers paid ahead stand on the other side.
  let customerAdvances = 0, supplierAdvances = 0, profit = 0, debit = 0, credit = 0;
  const trial: { id: string; name: string; type: string; debit: number; credit: number }[] = [];
  for (const [id, amount] of net) {
    const ledger = books.ledgers.get(id);
    if (!ledger || !amount) continue;
    debit += Math.max(0, amount); credit += Math.max(0, -amount);
    trial.push({ id, name: ledger.name, type: LEDGER_TYPES[ledger.type].label, debit: Math.max(0, amount), credit: Math.max(0, -amount) });
    const nature = natureOf(ledger);
    if (nature === 'INCOME' || nature === 'EXPENSE') { profit -= amount; continue; }
    if (ledger.type === 'DEBTOR' && amount < 0) { customerAdvances -= amount; continue; }
    if (ledger.type === 'CREDITOR' && amount > 0) { supplierAdvances += amount; continue; }
    const shown = nature === 'ASSET' ? amount : -amount;
    const g = groups.get(ledger.type) || { type: ledger.type, label: LEDGER_TYPES[ledger.type].label, amount: 0, ledgers: [] };
    g.amount += shown;
    g.ledgers.push({ id, name: ledger.name, amount: shown });
    groups.set(ledger.type, g);
  }
  const side = (nature: 'ASSET' | 'LIABILITY') => [...groups.values()].filter((g) => LEDGER_TYPES[g.type].nature === nature).map((g) => ({ ...g, ledgers: g.ledgers.sort((a, b) => b.amount - a.amount) }));
  const assets = side('ASSET'), liabilities = side('LIABILITY');
  const sum = (rows: SheetGroup[]) => rows.reduce((s, g) => s + g.amount, 0);
  return {
    assets, liabilities, customerAdvances, supplierAdvances, profit,
    totalAssets: sum(assets) + supplierAdvances,
    totalLiabilities: sum(liabilities) + customerAdvances + profit,
    trial: trial.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)), trialDebit: debit, trialCredit: credit,
  };
}
export type BalanceSheet = ReturnType<typeof balanceSheet>;
