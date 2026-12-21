import { stockAt, stockOf } from '@/lib/inventory/stock';
import { everyBranch, type BranchContext, type BranchOnly } from '@/lib/branches';
import { SanityStore } from '@/lib/sanity/db';
import { monthKey } from '@/lib/dates';
import { vendorBalances } from '@/lib/vendors/ledger';
import { natureOf } from '@/lib/accounts/groups';
import { loadLedgers, loadOwnVouchers, mergedLedger } from '@/lib/accounts/vouchers';
import { DateRange, invoiceDate, invoicesInRange, isRevenueBearing, loadInvoices, invoiceTotal } from '@/lib/reports';

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function purchaseDate(p: any): Date | null {
  const raw = p?.purchaseDate || p?.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Purchases that were received: drafts and cancelled bills are left out of every report. */
export async function loadPurchases(only: BranchOnly = everyBranch): Promise<any[]> {
  const rows = (await SanityStore.fetchAllCached('purchase')) as any[];
  return rows.filter(only).filter((p) => !['DRAFT', 'CANCELLED', 'VOID'].includes(String(p.status || 'COMPLETED').toUpperCase()));
}

/** Goods value before GST; bills entered before that was recorded have only a total and a tax. */
export const purchaseTaxable = (p: any): number =>
  num(p.taxableTotal) || Math.max(0, num(p.netAmount ?? p.totalAmount) - num(p.taxTotal) - num(p.otherCost));

/**
 * Goods value and GST of a purchase return. Returns entered before GST was
 * recorded on them have only the goods value, and change no GST.
 */
export const purchaseReturnValue = (r: any) => ({ taxable: num(r.taxableAmount ?? r.returnAmount), tax: num(r.taxTotal), total: num(r.returnAmount) });

export async function loadPurchaseReturns(range: DateRange, only: BranchOnly = everyBranch): Promise<any[]> {
  return (await SanityStore.fetchAllCached<any>('purchaseReturn')).filter(only).filter((r) => { const d = new Date(r.createdAt); return d >= range.start && d <= range.end; });
}

export function purchasesInRange(purchases: any[], range: DateRange): any[] {
  return purchases.filter((p) => {
    const d = purchaseDate(p);
    return d && d >= range.start && d <= range.end;
  });
}

export function num(v: any): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export interface SalesReturnValue { taxable: number; tax: number; cgst: number; sgst: number; igst: number; total: number }

/**
 * Goods value and GST of every sales return, by return id. Returns are stored
 * at what the customer paid, GST included, so the tax is taken out at the rate
 * of the returned lines. The return that takes back the last of a bill gets
 * whatever tax is left on it, so a bill returned in full comes to nothing.
 * Pass all returns of the bills, not only those of one period.
 */
export function salesReturnValues(returns: any[], invoices: any[], linesOf: (inv: any) => any[]): Map<string, SalesReturnValue> {
  const invoiceById = new Map(invoices.map((i) => [bareId(i.id), i]));
  const left = new Map<string, SalesReturnValue>();
  const values = new Map<string, SalesReturnValue>();
  for (const r of [...returns].sort((a, b) => String(salesReturnDate(a)).localeCompare(String(salesReturnDate(b))))) {
    const total = num(r.returnValue ?? r.refundAmount ?? r.totalAmount);
    const inv = invoiceById.get(bareId(r.invoiceId));
    if (!inv) { values.set(String(r.id), { taxable: total, tax: 0, cgst: 0, sgst: 0, igst: 0, total }); continue; }

    const key = bareId(inv.id);
    const billTax = num(inv.taxTotal ?? inv.taxAmount);
    const rest = left.get(key) || { taxable: Math.max(0, invoiceTotal(inv) - num(inv.roundOff) - billTax), tax: billTax, cgst: num(inv.cgst), sgst: num(inv.sgst), igst: num(inv.igst), total: invoiceTotal(inv) };
    let value: SalesReturnValue = { ...rest, total };
    if (total < rest.total) {
      const lines = linesOf(inv);
      let worth = 0, taxIn = 0;
      for (const it of r.items || []) {
        const amount = num(it.amount) || num(it.unitValue ?? it.unitPrice) * num(it.quantity);
        worth += amount;
        taxIn += amount * lineTaxShare(lines.find((l) => bareId(l.productId) === bareId(it.productId)), inv);
      }
      const tax = Math.min(rest.tax, Math.round(total * (worth > 0 ? taxIn / worth : billTaxShare(inv))));
      // Older bills did not record how their GST was split.
      const part = (k: 'cgst' | 'igst') => (billTax > 0 ? Math.min(rest[k], Math.round((tax * num(inv[k])) / billTax)) : 0);
      const cgst = part('cgst'), igst = part('igst');
      value = { taxable: total - tax, tax, cgst, igst, sgst: num(inv.sgst) ? Math.min(rest.sgst, tax - cgst - igst) : 0, total };
    }
    values.set(String(r.id), value);
    left.set(key, { taxable: rest.taxable - value.taxable, tax: rest.tax - value.tax, cgst: rest.cgst - value.cgst, sgst: rest.sgst - value.sgst, igst: rest.igst - value.igst, total: rest.total - value.total });
  }
  return values;
}

const salesReturnDate = (r: any) => r.returnDate || r.createdAt;
/** The part of a bill, or of one of its lines, that is GST. */
const billTaxShare = (inv: any): number => { const total = invoiceTotal(inv); return total > 0 ? num(inv.taxTotal ?? inv.taxAmount) / total : 0; };
function lineTaxShare(line: any, inv: any): number {
  if (!line || num(inv.taxTotal ?? inv.taxAmount) <= 0) return billTaxShare(inv);
  if (line.taxAmount != null && num(line.total) > 0) return num(line.taxAmount) / num(line.total);
  const rate = line.snapshotTaxPercent ?? line.gstPercent;
  return rate == null ? billTaxShare(inv) : num(rate) / (100 + num(rate));
}

/** Sales returns made in a period with their GST. Returns on voided bills are left out, as the bill itself is. */
export async function loadSalesReturns(range: DateRange, only: BranchOnly = everyBranch): Promise<{ ret: any; inv: any; date: Date; value: SalesReturnValue }[]> {
  const [returns, invoices, legacyItems] = await Promise.all([SanityStore.fetchAllCached<any>('salesReturn'), loadInvoices(), SanityStore.fetchAllCached<any>('invoiceItem')]);
  const values = salesReturnValues(returns, invoices, billCosting([], legacyItems).linesOf);
  const invoiceById = new Map(invoices.map((i) => [bareId(i.id), i]));
  return returns.filter(only)
    .map((ret) => ({ ret, inv: invoiceById.get(bareId(ret.invoiceId)), date: new Date(salesReturnDate(ret)), value: values.get(String(ret.id))! }))
    .filter((r) => r.inv && isRevenueBearing(r.inv) && r.date >= range.start && r.date <= range.end);
}

/** Output GST (sales less sales returns) and input GST (purchases less purchase returns) per month over the range, in paise. */
export async function gstSummary(range: DateRange, only: BranchOnly = everyBranch) {
  const [invoices, purchases, broughtBack, sentBack] = await Promise.all([loadInvoices(only), loadPurchases(only), loadSalesReturns(range, only), loadPurchaseReturns(range, only)]);
  const sales = invoicesInRange(invoices, range).filter(isRevenueBearing);
  const buys = purchasesInRange(purchases, range);

  const months = new Map<string, any>();
  const month = (key: string) =>
    months.get(key) ||
    months.set(key, {
      month: key,
      label: monthLabel(key),
      salesTaxable: 0, outputCgst: 0, outputSgst: 0, outputIgst: 0, outputTax: 0, salesTotal: 0, invoices: 0,
      purchaseTaxable: 0, inputCgst: 0, inputSgst: 0, inputIgst: 0, inputTax: 0, purchaseTotal: 0, purchases: 0,
      netPayable: 0,
    }).get(key);

  for (const inv of sales) {
    const d = invoiceDate(inv)!;
    const m = month(monthKey(d));
    const tax = num(inv.taxTotal ?? inv.taxAmount);
    const total = invoiceTotal(inv);
    m.invoices += 1;
    m.salesTotal += total;
    m.salesTaxable += Math.max(0, total - num(inv.roundOff) - tax);
    m.outputCgst += num(inv.cgst);
    m.outputSgst += num(inv.sgst);
    m.outputIgst += num(inv.igst);
    m.outputTax += tax;
  }
  for (const { date, value } of broughtBack) {
    const m = month(monthKey(date));
    m.salesTotal -= value.total;
    m.salesTaxable -= value.taxable;
    m.outputCgst -= value.cgst;
    m.outputSgst -= value.sgst;
    m.outputIgst -= value.igst;
    m.outputTax -= value.tax;
  }
  for (const p of buys) {
    const d = purchaseDate(p)!;
    const m = month(monthKey(d));
    const tax = num(p.taxTotal);
    m.purchases += 1;
    m.purchaseTotal += num(p.netAmount ?? p.totalAmount);
    m.purchaseTaxable += purchaseTaxable(p);
    m.inputCgst += num(p.cgst);
    m.inputSgst += num(p.sgst);
    m.inputIgst += num(p.igst);
    m.inputTax += tax;
  }
  for (const r of sentBack) {
    const m = month(monthKey(new Date(r.createdAt)));
    const v = purchaseReturnValue(r);
    m.purchaseTotal -= v.total;
    m.purchaseTaxable -= v.taxable;
    m.inputCgst -= num(r.cgst);
    m.inputSgst -= num(r.sgst);
    m.inputIgst -= num(r.igst);
    m.inputTax -= v.tax;
  }

  const rows = [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  for (const r of rows) r.netPayable = r.outputTax - r.inputTax;
  const totals = rows.reduce(
    (t, r) => {
      for (const k of Object.keys(t)) t[k] += num(r[k]);
      return t;
    },
    { salesTaxable: 0, outputTax: 0, outputCgst: 0, outputSgst: 0, outputIgst: 0, salesTotal: 0, invoices: 0, purchaseTaxable: 0, inputTax: 0, inputCgst: 0, inputSgst: 0, inputIgst: 0, purchaseTotal: 0, purchases: 0, netPayable: 0 } as Record<string, number>
  );
  return { months: rows, totals };
}

/** Customer dues (unpaid balances) and advances (paid more than billed). */
export async function duesSummary(only: BranchOnly = everyBranch) {
  const [allInvoices, vendors, balances] = await Promise.all([loadInvoices(only), SanityStore.fetchAllCached('vendor'), vendorBalances()]);
  const invoices = allInvoices.filter(isRevenueBearing);
  const payables = vendors
    .map((v: any) => ({ id: String(v.id), name: v.name || v.companyName || String(v.id), phone: v.phone || '', ...(balances.get(String(v.id)) || { balance: 0, purchases: 0, returns: 0, payments: 0, lastPaymentAt: null, lastPurchaseAt: null }) }))
    .filter((v: any) => v.balance > 0)
    .sort((a: any, b: any) => b.balance - a.balance);
  const now = Date.now();
  const dues: any[] = [];
  const advances: any[] = [];
  for (const inv of invoices) {
    const total = invoiceTotal(inv);
    // Older bills keep the money received as `amountPaid`.
    const paid = num(inv.paidAmount ?? inv.amountPaid);
    const balance = inv.balanceAmount != null ? num(inv.balanceAmount) : total - paid;
    const d = invoiceDate(inv);
    const base = {
      id: inv.id,
      invoiceNumber: inv.invoiceNumber || inv.id,
      customerId: inv.customerId || null,
      customerName: inv.customerName || inv.customer?.fullName || 'Walk-in',
      customerPhone: inv.customerPhone || inv.customer?.phone || '',
      date: d ? d.toISOString() : null,
      ageDays: d ? Math.max(0, Math.floor((now - d.getTime()) / 86400000)) : 0,
      total,
      paid,
    };
    if (balance > 0) dues.push({ ...base, balance });
    else if (paid > total && total > 0) advances.push({ ...base, advance: paid - total });
  }
  dues.sort((a, b) => b.ageDays - a.ageDays);
  advances.sort((a, b) => b.advance - a.advance);
  const bucket = (max: number, min = 0) => dues.filter((r) => r.ageDays >= min && r.ageDays < max).reduce((s, r) => s + r.balance, 0);
  return {
    dues,
    advances,
    payables,
    totals: {
      payableAmount: payables.reduce((s: number, r: any) => s + r.balance, 0),
      payableCount: payables.length,
      dueAmount: dues.reduce((s, r) => s + r.balance, 0),
      dueCount: dues.length,
      advanceAmount: advances.reduce((s, r) => s + r.advance, 0),
      advanceCount: advances.length,
      aging: { current: bucket(31), d31to60: bucket(61, 31), d61to90: bucket(91, 61), over90: dues.filter((r) => r.ageDays >= 91).reduce((s, r) => s + r.balance, 0) },
    },
  };
}

/** Stock on hand valued at cost and at selling price, grouped by category. */
export async function closingStockSummary(at: BranchContext | null = null) {
  const [products, categories] = await Promise.all([SanityStore.fetchAllCached('product'), SanityStore.fetchAllCached('category')]);
  const catName = (id: any) => {
    const key = String(id ?? '').replace(/^category\./, '');
    const c = (categories as any[]).find((x) => String(x.id).replace(/^category\./, '') === key);
    return c ? { id: String(c.id), name: c.name } : { id: 'uncategorized', name: 'Uncategorized' };
  };
  const groups = new Map<string, any>();
  for (const p of products as any[]) {
    if (p.isActive === false || p.trackInventory === false || p.isLabOrderItem) continue;
    const stock = at?.branch ? stockAt(p, at) : stockOf(p);
    const cat = catName(p.categoryId);
    const g = groups.get(cat.id) || { categoryId: cat.id, category: cat.name, products: 0, inStockProducts: 0, units: 0, costValue: 0, retailValue: 0 };
    g.products += 1;
    if (stock > 0) g.inStockProducts += 1;
    g.units += stock;
    g.costValue += stock * num(p.costPrice);
    g.retailValue += stock * num(p.sellingPrice ?? p.price);
    groups.set(cat.id, g);
  }
  const rows = [...groups.values()].sort((a, b) => b.costValue - a.costValue);
  const totals = rows.reduce(
    (t, r) => ({ products: t.products + r.products, inStockProducts: t.inStockProducts + r.inStockProducts, units: t.units + r.units, costValue: t.costValue + r.costValue, retailValue: t.retailValue + r.retailValue }),
    { products: 0, inStockProducts: 0, units: 0, costValue: 0, retailValue: 0 }
  );
  return { asOf: new Date().toISOString(), categories: rows, totals };
}

const LOSS_REASONS: Record<string, RegExp> = {
  damage: /damag|broken/i,
  loss: /lost|stolen|loss|missing/i,
  expired: /expir/i,
};

/** Stock written off as damaged, lost or expired, valued at cost. */
export async function lossDamageSummary(range: DateRange, only: BranchOnly = everyBranch) {
  const [movements, products] = await Promise.all([SanityStore.fetchAllCached('inventoryMovement'), SanityStore.fetchAllCached('product')]);
  const productById = new Map((products as any[]).map((p) => [String(p.id), p]));
  const rows: any[] = [];
  for (const m of (movements as any[]).filter(only)) {
    if (String(m.movementType || '').toUpperCase() !== 'ADJUSTMENT_SUBTRACT') continue;
    const raw = m.movementDate || m.createdAt;
    const d = raw ? new Date(raw) : null;
    if (!d || Number.isNaN(d.getTime()) || d < range.start || d > range.end) continue;
    let reason: string | null = m.reasonCode && LOSS_REASONS[m.reasonCode] ? m.reasonCode : null;
    if (!reason) {
      for (const [key, re] of Object.entries(LOSS_REASONS)) {
        if (re.test(String(m.notes || ''))) { reason = key; break; }
      }
    }
    if (!reason) continue;
    const product = productById.get(String(m.productId));
    const qty = Math.abs(num(m.quantity));
    const unitCost = num(product?.costPrice);
    rows.push({
      id: m.id,
      date: d.toISOString(),
      productId: m.productId,
      productName: m.productName || product?.name || 'Unknown',
      sku: product?.sku || '',
      quantity: qty,
      unitCost,
      value: qty * unitCost,
      reason,
      notes: m.notes || '',
    });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date));
  const byReason = Object.keys(LOSS_REASONS).map((key) => ({
    reason: key,
    quantity: rows.filter((r) => r.reason === key).reduce((s, r) => s + r.quantity, 0),
    value: rows.filter((r) => r.reason === key).reduce((s, r) => s + r.value, 0),
  }));
  return {
    rows,
    byReason,
    totals: { quantity: rows.reduce((s, r) => s + r.quantity, 0), value: rows.reduce((s, r) => s + r.value, 0), entries: rows.length },
  };
}

const bareId = (id: unknown) => String(id ?? '').replace(/^[a-zA-Z]+\./, '');

/**
 * What sold goods cost.
 *
 * Goods are costed at the price recorded on the bill line when it was sold;
 * bills from before that was recorded use the product's current cost.
 */
export function billCosting(products: any[], legacyItems: any[]) {
  const productCost = new Map(products.map((p) => [bareId(p.id), num(p.costPrice)]));
  const legacyByInvoice = new Map<string, any[]>();
  for (const it of legacyItems) legacyByInvoice.set(bareId(it.invoiceId), [...(legacyByInvoice.get(bareId(it.invoiceId)) || []), it]);
  const linesOf = (inv: any): any[] => (inv.items?.length ? inv.items : legacyByInvoice.get(bareId(inv.id)) || []);
  const unitCost = (line: any, productId: unknown) => num(line?.costPrice ?? line?.snapshotCostPrice ?? productCost.get(bareId(productId)));
  return {
    linesOf, unitCost,
    goodsCost: (inv: any) => linesOf(inv).reduce((s, line) => s + unitCost(line, line.productId) * num(line.quantity), 0),
    returnCost: (ret: any, inv: any) => (ret.items || []).reduce((s: number, it: any) => {
      const line = inv && linesOf(inv).find((l) => bareId(l.productId) === bareId(it.productId));
      return s + unitCost(line, it.productId) * num(it.quantity);
    }, 0),
  };
}

/** Freight and other costs on a supplier bill, less any extra discount on the whole bill. */
export const purchaseCharges = (p: any): number => num(p.netAmount ?? p.totalAmount) - num(p.taxTotal) - purchaseTaxable(p);

/** Income and expenses entered by voucher, per ledger: they belong in the profit of the period. */
async function voucherResult(range: DateRange, only: BranchOnly) {
  const [vouchers, ledgers] = await Promise.all([loadOwnVouchers(), loadLedgers()]);
  const totals = new Map<string, number>();
  for (const v of vouchers.filter(only)) {
    const d = new Date(v.date);
    if (d < range.start || d > range.end) continue;
    for (const l of v.lines) { const id = mergedLedger(ledgers, l.ledgerId); totals.set(id, (totals.get(id) || 0) + l.debit - l.credit); }
  }
  const pick = (nature: 'INCOME' | 'EXPENSE', sign: 1 | -1) => [...totals]
    .filter(([id, net]) => net && ledgers.has(id) && natureOf(ledgers.get(id)!) === nature)
    .map(([id, net]) => ({ name: ledgers.get(id)!.name, amount: net * sign }));
  return { income: pick('INCOME', -1), expenses: pick('EXPENSE', 1) };
}

/**
 * Trading result of a period, without GST: what was sold, less what those goods
 * cost, what was written off and what was spent running the shop. Expenses
 * count on their own date whether or not they are paid yet.
 */
export async function profitLossSummary(range: DateRange, only: BranchOnly = everyBranch) {
  const [invoices, legacyItems, returns, products, expenses, writeOffs, purchases, vouchers] = await Promise.all([
    loadInvoices(),
    SanityStore.fetchAllCached<any>('invoiceItem'),
    SanityStore.fetchAllCached<any>('salesReturn'),
    SanityStore.fetchAllCached<any>('product'),
    SanityStore.fetchAllCached<any>('expense', '!defined(cancelledAt)'),
    lossDamageSummary(range, only),
    loadPurchases(only),
    voucherResult(range, only),
  ]);
  const inRange = (raw: unknown) => { const d = new Date(String(raw)); return d >= range.start && d <= range.end; };
  const { linesOf, unitCost, goodsCost: costOf, returnCost } = billCosting(products, legacyItems);
  let missingCost = 0;

  const sold = invoicesInRange(invoices.filter(only), range);
  let sales = 0, goodsCost = 0;
  for (const inv of sold) {
    sales += invoiceTotal(inv) * (1 - billTaxShare(inv));
    goodsCost += costOf(inv);
    missingCost += linesOf(inv).filter((line) => !unitCost(line, line.productId)).length;
  }
  const invoiceById = new Map(invoices.map((i) => [bareId(i.id), i]));
  const returnValues = salesReturnValues(returns, invoices, linesOf);
  let returned = 0;
  for (const r of returns.filter(only).filter((x) => inRange(x.returnDate || x.createdAt))) {
    const inv = invoiceById.get(bareId(r.invoiceId));
    // A voided bill is already out of sales altogether.
    if (inv && !isRevenueBearing(inv)) continue;
    const { total, tax } = returnValues.get(String(r.id))!;
    returned += total - tax;
    goodsCost -= returnCost(r, inv);
  }
  const spent = expenses.filter(only).filter((e) => inRange(e.expenseDate));
  const byPurpose = new Map<string, number>();
  for (const e of spent) byPurpose.set(e.purpose, (byPurpose.get(e.purpose) || 0) + num(e.amount));
  const expenseTotal = spent.reduce((s, e) => s + num(e.amount), 0);

  const netSales = Math.round(sales - returned);
  const bought = purchasesInRange(purchases, range);
  const charges = bought.reduce((s, p) => s + purchaseCharges(p), 0);
  const grossProfit = netSales - Math.round(goodsCost) - charges;
  const total = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);
  return {
    invoices: sold.length,
    sales: Math.round(sales), returns: Math.round(returned), netSales,
    goodsCost: Math.round(goodsCost), purchaseCharges: charges, grossProfit,
    writeOffs: writeOffs.totals.value,
    expenses: expenseTotal, expensesByPurpose: [...byPurpose].map(([purpose, amount]) => ({ purpose, amount })).sort((a, b) => b.amount - a.amount),
    otherIncome: vouchers.income, otherExpenses: vouchers.expenses,
    netProfit: grossProfit - writeOffs.totals.value - expenseTotal + total(vouchers.income) - total(vouchers.expenses),
    purchases: bought.reduce((s, p) => s + purchaseTaxable(p), 0),
    missingCost,
  };
}
export type ProfitLossData = Awaited<ReturnType<typeof profitLossSummary>>;
