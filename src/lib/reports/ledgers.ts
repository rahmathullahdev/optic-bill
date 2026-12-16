import { SanityStore } from '@/lib/sanity/db';
import { vendorBalances } from '@/lib/vendors/ledger';
import { DateRange, invoiceDate, invoicesInRange, isRevenueBearing, loadInvoices, invoiceTotal } from '@/lib/reports';

/** YYYY-MM key for monthly grouping. */
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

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

export async function loadPurchases(): Promise<any[]> {
  const rows = (await SanityStore.fetchAll('purchase')) as any[];
  return rows.filter((p) => String(p.status || 'COMPLETED').toUpperCase() !== 'DRAFT');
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

/** Output GST (sales) and input GST (purchases) per month over the range, in paise. */
export async function gstSummary(range: DateRange) {
  const [invoices, purchases] = await Promise.all([loadInvoices(), loadPurchases()]);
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
  for (const p of buys) {
    const d = purchaseDate(p)!;
    const m = month(monthKey(d));
    const tax = num(p.taxTotal);
    m.purchases += 1;
    m.purchaseTotal += num(p.netAmount ?? p.totalAmount);
    m.purchaseTaxable += num(p.taxableTotal);
    m.inputCgst += num(p.cgst);
    m.inputSgst += num(p.sgst);
    m.inputIgst += num(p.igst);
    m.inputTax += tax;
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
export async function duesSummary() {
  const [allInvoices, vendors, balances] = await Promise.all([loadInvoices(), SanityStore.fetchAll('vendor'), vendorBalances()]);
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
    const paid = num(inv.paidAmount);
    const balance = inv.balanceAmount !== undefined ? num(inv.balanceAmount) : total - paid;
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
export async function closingStockSummary() {
  const [products, categories] = await Promise.all([SanityStore.fetchAll('product'), SanityStore.fetchAll('category')]);
  const catName = (id: any) => {
    const key = String(id ?? '').replace(/^category\./, '');
    const c = (categories as any[]).find((x) => String(x.id).replace(/^category\./, '') === key);
    return c ? { id: String(c.id), name: c.name } : { id: 'uncategorized', name: 'Uncategorized' };
  };
  const groups = new Map<string, any>();
  for (const p of products as any[]) {
    if (p.isActive === false || p.trackInventory === false || p.isLabOrderItem) continue;
    const stock = num(p.stockQuantity ?? p.stock);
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
export async function lossDamageSummary(range: DateRange) {
  const [movements, products] = await Promise.all([SanityStore.fetchAll('inventoryMovement'), SanityStore.fetchAll('product')]);
  const productById = new Map((products as any[]).map((p) => [String(p.id), p]));
  const rows: any[] = [];
  for (const m of movements as any[]) {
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
