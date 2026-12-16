import { SanityStore } from '@/lib/sanity/db';

/**
 * Shared report helpers.
 *
 * Every report must derive its numbers from stored documents. The previous
 * implementations returned invented figures (fixed percentage splits, a
 * hardcoded "10 units sold" per product, retentionRate: 100), and their handlers
 * were declared as `GET()` with no `Request`, so they structurally could not
 * read the date range the UI was sending.
 */

export interface DateRange {
  start: Date;
  end: Date;
  /** Inclusive list of YYYY-MM-DD day keys covering the range. */
  days: string[];
  label: string;
}

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Local-time YYYY-MM-DD. Avoids toISOString(), which shifts to UTC. */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateParam(raw: string): Date {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T00:00:00`);
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * Reads `date`, `startDate`/`endDate` (YYYY-MM-DD or ISO), or a `range` preset
 * from the query string. Defaults to the last 30 days.
 */
export function parseRange(url: string): DateRange {
  const params = new URL(url).searchParams;
  const preset = (params.get('range') || '30d').toLowerCase();

  const presetDays: Record<string, number> = {
    today: 1,
    '7d': 7,
    '30d': 30,
    '90d': 90,
    '180d': 180,
    '365d': 365,
  };

  const singleDate = params.get('date');
  const endParam = params.get('endDate') || singleDate;
  const startParam = params.get('startDate') || singleDate;

  const end = endParam
    ? endOfDay(parseDateParam(endParam))
    : endOfDay(new Date());

  const start = startParam
    ? startOfDay(parseDateParam(startParam))
    : startOfDay(new Date(end.getTime() - (presetDays[preset] ?? 30) * MS_PER_DAY + MS_PER_DAY));

  const days: string[] = [];
  for (let t = start.getTime(); t <= end.getTime(); t += MS_PER_DAY) {
    days.push(dayKey(new Date(t)));
  }

  return {
    start,
    end,
    days,
    label: startParam || endParam ? `${startParam ?? ''}..${endParam ?? ''}` : preset,
  };
}

export function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function endOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

/** Canonical invoice amount in paise. */
export function invoiceTotal(invoice: any): number {
  return Number(invoice?.grandTotal ?? invoice?.finalAmount ?? invoice?.totalAmount ?? 0) || 0;
}

export function invoiceDate(invoice: any): Date | null {
  const raw = invoice?.invoiceDate || invoice?.createdAt;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isVoid(invoice: any): boolean {
  return String(invoice?.status || '').toUpperCase() === 'VOID';
}

export function isDraft(invoice: any): boolean {
  return String(invoice?.status || '').toUpperCase() === 'DRAFT';
}

/** Drops voided and draft invoices; a void must never count as revenue. */
export function isRevenueBearing(invoice: any): boolean {
  return !isVoid(invoice) && !isDraft(invoice);
}

export function invoicesInRange(invoices: any[], range: DateRange): any[] {
  return invoices.filter((inv) => {
    if (!isRevenueBearing(inv)) return false;
    const d = invoiceDate(inv);
    return !!d && d >= range.start && d <= range.end;
  });
}

export function sumBy<T>(rows: T[], pick: (row: T) => number): number {
  return rows.reduce((acc, row) => acc + (Number(pick(row)) || 0), 0);
}

/** Builds a { [productId]: { unitsSold, revenue } } map from invoice lines. */
export function aggregateLines(
  invoices: any[]
): Record<string, { unitsSold: number; revenue: number }> {
  const out: Record<string, { unitsSold: number; revenue: number }> = {};

  for (const inv of invoices) {
    for (const item of inv.items || []) {
      const key = String(item.productId);
      if (!out[key]) out[key] = { unitsSold: 0, revenue: 0 };
      out[key].unitsSold += Number(item.quantity) || 0;
      out[key].revenue += Number(item.total ?? (Number(item.price) || 0) * (Number(item.quantity) || 0));
    }
  }

  return out;
}

/**
 * Splits payment totals by tender.
 *
 * Only counts payments that were actually recorded. The previous version
 * attributed an invoice's entire paidAmount to CASH whenever the `payments`
 * array was missing, which corrupted cash-drawer reconciliation.
 */
export function paymentsByMethod(invoices: any[]): Record<string, number> {
  const totals: Record<string, number> = {
    CASH: 0,
    CARD: 0,
    UPI: 0,
    BANK_TRANSFER: 0,
    CHEQUE: 0,
  };

  for (const inv of invoices) {
    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    for (const p of payments) {
      if (String(p.status || 'COMPLETED').toUpperCase() === 'REFUNDED') continue;
      const method = String(p.paymentMethod || p.method || '').toUpperCase();
      if (!method) continue;
      totals[method] = (totals[method] || 0) + (Number(p.amount) || 0);
    }
  }

  return totals;
}

/** Invoice counts grouped into the three states the UI can display. */
export function paymentStatusCounts(invoices: any[]) {
  let paid = 0;
  let partial = 0;
  let unpaid = 0;

  for (const inv of invoices) {
    // New invoices carry `status`, legacy ones `paymentStatus`; when neither
    // says PAID/PARTIAL, fall back to the money actually collected.
    const status = String(inv.paymentStatus || inv.status || '').toUpperCase();
    const total = invoiceTotal(inv) - (Number(inv.returnedAmount) || 0);
    const collected = (Number(inv.paidAmount ?? inv.amountPaid) || 0) - (Number(inv.refundedAmount) || 0);
    if (status === 'PAID' || (total > 0 && collected >= total)) paid += 1;
    else if (status === 'PARTIAL' || collected > 0) partial += 1;
    else unpaid += 1;
  }

  return { paid, partial, unpaid };
}

export async function loadInvoices() {
  return (await SanityStore.fetchAll('invoice')) as any[];
}

/**
 * Groups invoices into a fixed number of trend buckets.
 *
 * Resolves to days for short ranges, weeks for a few months and months for a
 * year, so a chart never receives 365 bars. Every bucket in the range is emitted,
 * including empty ones, so gaps stay visible instead of collapsing the axis.
 */
export function bucketize(
  range: DateRange,
  invoices: any[],
  pick: (invoice: any) => number
): { label: string; value: number }[] {
  const span = range.days.length;
  const mode: 'day' | 'week' | 'month' = span <= 31 ? 'day' : span <= 120 ? 'week' : 'month';

  const keyOf = (invoice: any): string | null => {
    const d = invoiceDate(invoice);
    if (!d) return null;
    if (mode === 'day') return dayKey(d);
    if (mode === 'week') {
      const monday = startOfDay(new Date(d.getTime() - ((d.getDay() + 6) % 7) * MS_PER_DAY));
      return `w:${dayKey(monday)}`;
    }
    return `m:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  const totals = new Map<string, number>();
  for (const inv of invoices) {
    const key = keyOf(inv);
    if (!key) continue;
    totals.set(key, (totals.get(key) || 0) + (Number(pick(inv)) || 0));
  }

  if (mode === 'month') {
    const months: { label: string; value: number }[] = [];
    const cursor = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
    while (cursor <= range.end) {
      const key = `m:${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
      months.push({
        label: cursor.toLocaleString('en-IN', { month: 'short', year: '2-digit' }),
        value: totals.get(key) || 0,
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return months;
  }

  const labels: Record<string, string> = {};
  const dates: Record<string, Date> = {};
  for (const day of range.days) {
    const d = new Date(`${day}T00:00:00`);
    dates[day] = d;
    if (mode === 'day') {
      labels[day] = d.toLocaleDateString('en-IN', { weekday: 'short' });
    } else {
      const monday = startOfDay(new Date(d.getTime() - ((d.getDay() + 6) % 7) * MS_PER_DAY));
      labels[day] = monday.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
    }
  }

  // Collapse duplicate labels (several days share one week label).
  const seen = new Map<string, { label: string; value: number }>();
  for (const day of range.days) {
    const label = labels[day];
    const key =
      mode === 'week'
        ? `w:${dayKey(startOfDay(new Date(dates[day].getTime() - ((dates[day].getDay() + 6) % 7) * MS_PER_DAY)))}`
        : day;
    const existing = seen.get(key);
    const value = totals.get(key) || 0;
    if (existing) existing.value += value;
    else seen.set(key, { label, value });
  }

  return range.days
    .map((day) => {
      const d = dates[day];
      const key =
        mode === 'week'
          ? `w:${dayKey(startOfDay(new Date(d.getTime() - ((d.getDay() + 6) % 7) * MS_PER_DAY)))}`
          : day;
      return seen.get(key)!;
    })
    .filter((bucket, index, arr) => index === 0 || bucket.label !== arr[index - 1].label);
}