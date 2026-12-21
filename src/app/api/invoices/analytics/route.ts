import { NextResponse } from 'next/server';
import { sanityClient } from '@/lib/sanity/client';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchFilter, reportBranch } from '@/lib/branches';
import type { OrderAnalytics } from '@/lib/invoices/analytics';

interface Row {
  customerId?: string | number;
  customerName?: string;
  createdAt: string;
  grand: number;
  paid: number;
  balanceAmount?: number;
  paymentStatus?: string;
  status?: string;
  dueDate?: string;
}

/**
 * Orders → Analytics, worked out over every order here rather than from the
 * newest thousand in the browser.
 * Filters: from / to (ISO instants, inclusive), paymentStatus (PAID,
 * PARTIAL, UNPAID). tz is the viewer's Date.getTimezoneOffset() in minutes,
 * so revenue is grouped by the viewer's own days.
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const from = Date.parse(searchParams.get('from') || '');
    const to = Date.parse(searchParams.get('to') || '');
    const wanted = (searchParams.get('paymentStatus') || 'ALL').toUpperCase();
    const tz = Number(searchParams.get('tz')) || 0;

    const ofBranch = branchFilter(await reportBranch(req));
    const rows: Row[] = await sanityClient.fetch(
      `*[_type == "invoice" ${ofBranch.filter ? `&& ${ofBranch.filter}` : ''}] | order(coalesce(_createdAt, createdAt) desc) {
        customerId, customerName, "createdAt": coalesce(_createdAt, createdAt),
        "grand": coalesce(grandTotal, finalAmount, totalAmount, 0), "paid": coalesce(paidAmount, amountPaid, 0),
        balanceAmount, paymentStatus, status, dueDate
      }`,
      ofBranch.params || {}
    );

    const now = Date.now();
    const kpis = { totalOrders: 0, totalRevenue: 0, paidInvoices: 0, pendingInvoices: 0, overdueInvoices: 0 };
    const paymentStatus = { PAID: 0, PARTIAL: 0, UNPAID: 0 };
    const byDay = new Map<string, number>();
    const customers = new Map<string, { id: string; name: string; orderCount: number; totalSpent: number }>();

    for (const r of rows) {
      const created = Date.parse(r.createdAt);
      if (!Number.isNaN(from) && created < from) continue;
      if (!Number.isNaN(to) && created > to) continue;
      // The same payment status the orders list shows (app/api/invoices/route.ts).
      const grand = Number(r.grand) || 0;
      const paid = Number(r.paid) || 0;
      const balance = r.balanceAmount !== undefined && r.balanceAmount !== null ? Number(r.balanceAmount) : Math.max(0, grand - paid);
      const status = r.paymentStatus || (r.status === 'VOID' || r.status === 'DRAFT' ? r.status : balance <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID');
      if (wanted !== 'ALL' && status !== wanted) continue;

      kpis.totalOrders += 1;
      kpis.totalRevenue += grand;
      if (status === 'PAID') kpis.paidInvoices += 1;
      if (status === 'UNPAID' || status === 'PARTIAL') kpis.pendingInvoices += 1;
      if (r.dueDate && Date.parse(r.dueDate) < now && status !== 'PAID') kpis.overdueInvoices += 1;
      if (status === 'PAID' || status === 'PARTIAL' || status === 'UNPAID') paymentStatus[status] += 1;

      if (!Number.isNaN(created)) {
        const day = new Date(created - tz * 60_000).toISOString().slice(0, 10);
        byDay.set(day, (byDay.get(day) || 0) + grand);
      }
      if (r.customerId) {
        const id = String(r.customerId);
        const c = customers.get(id) || { id, name: r.customerName || `Customer #${id}`, orderCount: 0, totalSpent: 0 };
        c.orderCount += 1;
        c.totalSpent += grand;
        customers.set(id, c);
      }
    }

    const data: OrderAnalytics = {
      allOrders: rows.length,
      kpis,
      revenueByDay: [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([day, revenue]) => ({ day, revenue })),
      paymentStatus,
      topCustomers: [...customers.values()].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 5),
    };
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
