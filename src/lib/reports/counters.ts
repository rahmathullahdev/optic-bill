import { SanityStore } from '@/lib/sanity/db';
import { celebrating } from '@/lib/customers/celebrations';
import { dayKey } from '@/lib/dates';
import { everyBranch, type BranchOnly } from '@/lib/branches';
import { barcodeStatus } from '@/lib/products/barcode';
import { isPendingChallan } from '@/lib/purchases/challan';
import { DateRange, invoiceTotal, parseRange } from '@/lib/reports';
import { profitLossSummary } from '@/lib/reports/ledgers';
import { pendingOrders } from '@/lib/reports/registers';
import { statementSummary } from '@/lib/reports/statement';

const within = (raw: unknown, range: DateRange) => { const d = new Date(String(raw || '')); return d >= range.start && d <= range.end; };

/** The money side of one period; profit is worked out only for those allowed to see it. */
const moneyOf = (range: DateRange, withProfit: boolean, only: BranchOnly) =>
  Promise.all([statementSummary(range, 'ALL', only), withProfit ? profitLossSummary(range, only) : null]);

/** Money and footfall of one period. */
function periodCounters(range: DateRange, [s, pl]: Awaited<ReturnType<typeof moneyOf>>, shared: { prescriptions: any[]; visitors: any[]; appointments: any[] }) {
  return {
    bills: s.billed.count, grossSale: s.billed.amount, returns: s.returns.amount, netSale: s.billed.amount - s.returns.amount,
    collection: s.received, refunds: s.refunded, expenses: s.expenses, supplierPayments: s.supplierPayments, netCash: s.net,
    profit: pl ? pl.netProfit : null,
    eyeTests: shared.prescriptions.filter((p) => within(p.prescriptionDate || p.createdAt, range)).length,
    visitors: shared.visitors.filter((v) => within(v.logDate, range)).reduce((n, v) => n + (Number(v.count) || 0), 0),
    appointments: shared.appointments.filter((a) => a.status !== 'CANCELLED' && within(a.scheduledAt, range)).length,
  };
}

/**
 * The counters on the home page: today, the chosen period, and what is waiting right now.
 * Every read starts at once (Bug 20): on a cold server the page waits for the slowest
 * collection, not for the collections and then the money summaries in turn.
 */
export async function dashboardCounters(range: DateRange, withProfit: boolean, only: BranchOnly = everyBranch) {
  const today = dayKey(new Date());
  const [prescriptions, visitors, appointments, pending, allProducts, allPurchases, customers, unprinted, todayMoney, periodMoney] = await Promise.all([
    SanityStore.fetchAllCached<any>('prescription', 'countInRecords != false'),
    SanityStore.fetchAllCached<any>('visitorLog'),
    SanityStore.fetchAllCached<any>('appointment'),
    pendingOrders(only),
    SanityStore.fetchAllCached<any>('product'),
    SanityStore.fetchAllCached<any>('purchase'),
    SanityStore.fetchAllCached<any>('customer'),
    SanityStore.fetchAllCached<any>('stockUnit', 'status == "AVAILABLE" && !defined(printedAt)'),
    moneyOf(parseRange(`http://shop/?date=${today}`), withProfit, only),
    moneyOf(range, withProfit, only),
  ]);
  const products = allProducts.filter((p) => p.isActive !== false);
  const purchases = allPurchases.filter(only);
  const shared = { prescriptions: prescriptions.filter(only), visitors: visitors.filter(only), appointments: appointments.filter(only) };
  const day = new URLSearchParams({ from: today, to: today });
  return {
    today: periodCounters(parseRange(`http://shop/?date=${today}`), todayMoney, shared),
    period: periodCounters(range, periodMoney, shared),
    waiting: {
      pendingOrders: pending.length,
      pendingOrderValue: pending.reduce((s, i) => s + invoiceTotal(i), 0),
      pendingBalance: pending.reduce((s, i) => s + i.balance, 0),
      barcodesToPrint: products.filter((p) => p.barcode && !p.barcodeNotRequired && !p.unitBarcodes && barcodeStatus(p) === 'PENDING_PRINT').length + unprinted.filter(only).length,
      pendingPurchases: purchases.filter((p) => String(p.status || '').toUpperCase() === 'DRAFT').length,
      pendingChallans: purchases.filter(isPendingChallan).length,
      missingPrice: products.filter((p) => !(Number(p.costPrice) > 0) || !(Number(p.sellingPrice) > 0)).length,
      birthdays: celebrating(customers, (c) => c.dateOfBirth || c.dob, day).length,
      anniversaries: celebrating(customers, (c) => c.anniversaryDate || c.anniversary, day).length,
    },
  };
}
export type DashboardCounters = Awaited<ReturnType<typeof dashboardCounters>>;
