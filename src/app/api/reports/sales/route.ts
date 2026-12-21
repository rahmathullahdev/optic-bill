import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import {
  parseRange,
  invoicesInRange,
  invoiceTotal,
  aggregateLines,
  paymentStatusCounts,
  sumBy,
  loadInvoices,
  bucketize,
} from '@/lib/reports';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const range = parseRange(req.url);
    // Independent reads, run together rather than one after another.
    const [invoices, customers, products] = (await Promise.all([
      reportBranch(req).then((at) => loadInvoices(at.only)),
      SanityStore.fetchAllCached('customer'),
      SanityStore.fetchAllCached('product'),
    ])) as [Awaited<ReturnType<typeof loadInvoices>>, any[], any[]];
    const scoped = invoicesInRange(invoices, range);

    const revenue = sumBy(scoped, invoiceTotal);
    const counts = paymentStatusCounts(scoped);
    const totalInvoices = scoped.length;
    const averageInvoiceValue = totalInvoices > 0 ? Math.round(revenue / totalInvoices) : 0;

    const orderCountByCustomer = new Map<string, number>();
    for (const inv of scoped) {
      if (!inv.customerId) continue;
      const key = String(inv.customerId);
      orderCountByCustomer.set(key, (orderCountByCustomer.get(key) || 0) + 1);
    }

    const topCustomers = [...orderCountByCustomer.entries()]
      .map(([id, orderCount]) => {
        const c = customers.find((x: any) => String(x.id) === id);
        if (!c) return null;
        // Revenue for this customer comes from their actual invoices in range.
        const custRevenue = sumBy(
          scoped.filter((i: any) => String(i.customerId) === id),
          invoiceTotal
        );
        return { id: c.id, name: c.name || c.fullName || 'Unknown', orderCount, revenue: custRevenue };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.revenue - a.revenue)
      .slice(0, 5);

    const lines = aggregateLines(scoped);
    const topProducts = Object.entries(lines)
      .map(([productId, agg]) => {
        const p = products.find((x: any) => String(x.id) === productId);
        if (!p) return null;
        return {
          id: p.id,
          name: p.name,
          sku: p.sku || '',
          unitsSold: agg.unitsSold,
          revenue: agg.revenue,
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.revenue - a.revenue)
      .slice(0, 5);

    const trend = bucketize(range, scoped, invoiceTotal).map((b) => ({
      label: b.label,
      sales: b.value,
    }));

    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          totalSales: revenue,
          revenue,
          totalInvoices,
          paidInvoices: counts.paid,
          unpaidInvoices: counts.unpaid,
          partialInvoices: counts.partial,
          averageInvoiceValue,
        },
        topCustomers,
        topProducts,
        trend,
        range: range.label,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}