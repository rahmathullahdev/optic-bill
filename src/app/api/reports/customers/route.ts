import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { SanityStore } from '@/lib/sanity/db';
import { monthKey } from '@/lib/dates';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import {
  parseRange,
  invoiceTotal,
  invoiceDate,
  isRevenueBearing,
  loadInvoices,
  sumBy,
} from '@/lib/reports';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const range = parseRange(req.url);
    const [customers, invoices] = (await Promise.all([
      SanityStore.fetchAllCached('customer'),
      reportBranch(req).then((at) => loadInvoices(at.only)),
    ])) as [any[], Awaited<ReturnType<typeof loadInvoices>>];

    // Group purchases per customer so returning/new/retention are measured
    // instead of assumed. The old route hardcoded returningCustomers: 0 and
    // retentionRate: 100 regardless of the data.
    const ordersByCustomer = new Map<string, any[]>();
    for (const inv of invoices) {
      if (!isRevenueBearing(inv) || !inv.customerId) continue;
      const key = String(inv.customerId);
      if (!ordersByCustomer.has(key)) ordersByCustomer.set(key, []);
      ordersByCustomer.get(key)!.push(inv);
    }

    let newCustomers = 0;
    let returningCustomers = 0;
    let totalOrdersInRange = 0;

    const inRangeOrders = new Map<string, number>();
    for (const [id, orders] of ordersByCustomer.entries()) {
      const scopedOrders = orders.filter((inv) => {
        const d = invoiceDate(inv);
        return d !== null && d >= range.start && d <= range.end;
      });
      const count = scopedOrders.length;
      inRangeOrders.set(id, count);
      totalOrdersInRange += count;

      if (count === 0) continue;
      const allTimeOrders = orders.length;
      if (allTimeOrders > 1 || count < allTimeOrders) returningCustomers += 1;
      else newCustomers += 1;
    }

    // Customers created inside the window but with no purchases yet.
    let newlyRegistered = 0;
    for (const c of customers) {
      const created = new Date(c.createdAt || c._createdAt || 0);
      if (created >= range.start && created <= range.end) newlyRegistered += 1;
    }

    const activeCustomers = inRangeOrders.size;
    const retentionRate =
      customers.length > 0 ? Math.round((activeCustomers / customers.length) * 100) : 0;

    // Monthly growth series, bucketed from the range days.
    const months: { label: string; customers: number }[] = [];
    const seenMonths = new Set<string>();
    for (const inv of invoices) {
      if (!isRevenueBearing(inv) || !inv.customerId) continue;
      const d = invoiceDate(inv);
      if (!d || d < range.start || d > range.end) continue;
      const key = monthKey(d);
      if (seenMonths.has(key)) continue;
      seenMonths.add(key);
      months.push({
        label: d.toLocaleString('en-IN', { month: 'short', year: '2-digit' }),
        customers: 0,
      });
    }
    for (const inv of invoices) {
      if (!isRevenueBearing(inv) || !inv.customerId) continue;
      const d = invoiceDate(inv);
      if (!d || d < range.start || d > range.end) continue;
      const label = d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
      const bucket = months.find((m) => m.label === label);
      if (bucket) bucket.customers += 1;
    }

    const topCustomersData = [...ordersByCustomer.entries()]
      .map(([id, orders]) => {
        const c = customers.find((x: any) => String(x.id) === id);
        if (!c) return null;
        const dates = orders
          .map((o) => invoiceDate(o))
          .filter((d): d is Date => d !== null)
          .sort((a, b) => b.getTime() - a.getTime());
        return {
          id: c.id,
          name: c.name || c.fullName || 'Unknown',
          email: c.email || '',
          phone: c.phone || '',
          customerType: c.customerType || 'REGULAR',
          orderCount: orders.length,
          revenue: sumBy(orders, invoiceTotal),
          lastPurchase: dates[0]?.toISOString() || c.lastVisit || c.createdAt || null,
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.revenue - a.revenue)
      .slice(0, 10);

    // Segmentation by real frequency buckets.
    const segments = [
      { name: 'Loyal', color: '#22c55e', min: 5 },
      { name: 'Regular', color: '#3b82f6', min: 2 },
      { name: 'New', color: '#f59e0b', min: 1 },
      { name: 'Dormant', color: '#94a3b8', min: 0 },
    ];

    const segmentationData = segments.map((seg) => ({
      name: seg.name,
      value: 0,
      color: seg.color,
    }));

    for (const [, orders] of ordersByCustomer.entries()) {
      const count = orders.length;
      if (count >= 5) segmentationData[0].value += 1;
      else if (count >= 2) segmentationData[1].value += 1;
      else if (count === 1) segmentationData[2].value += 1;
    }
    const activeIds = new Set(inRangeOrders.entries().filter(([, n]) => n > 0).map(([id]) => id));
    segmentationData[3].value = customers.length - activeIds.size;

    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          totalCustomers: customers.length,
          newCustomers: newCustomers + newlyRegistered,
          returningCustomers,
          activeCustomers,
          retentionRate,
          totalOrdersInRange,
          averageOrderValue:
            totalOrdersInRange > 0
              ? Math.round(sumBy(invoices.filter((i) => isRevenueBearing(i)), invoiceTotal) / totalOrdersInRange)
              : 0,
        },
        segmentationData,
        growthTrendData: months,
        topCustomersData,
        range: range.label,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}