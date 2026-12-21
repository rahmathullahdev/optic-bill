import { GET as getSales } from "@/app/api/reports/sales/route";
import { GET as getRevenue } from "@/app/api/reports/revenue/route";
import { GET as getCustomers } from "@/app/api/reports/customers/route";
import { GET as getLowStock } from "@/app/api/reports/low-stock/route";
import { GET as getCounters } from "@/app/api/reports/counters/route";
import { GET as getSettings } from "@/app/api/settings/route";
import { GET as getInvoices } from "@/app/api/invoices/route";
import { GET as getLabJobs } from "@/app/api/lab-jobs/route";
import { GET as getPrescriptions } from "@/app/api/prescriptions/route";
import { GET as getLocations } from "@/app/api/locations/route";
import { envelope, serverGet } from "@/lib/server/api";
import { getServerReportBranch, getServerSession } from "@/lib/server/session";
import { getDateRangeBounds, periodEndpoints, thisMonthKey } from "@/lib/dashboard/period";
import { invoicesEndpoint, readOrdersPage } from "@/lib/orders/list";
import { BRANCHES_ENDPOINT, type BranchesResponse } from "@/lib/locations";
import type { CountersResponse } from "@/components/dashboard/StoreCounters";
import type { SalesReportData, CustomerReportData, RevenueTrendData } from "@/services/report.service";
import type { ApiSettings } from "@/services/settings.service";
import { DashboardView, type DashboardPeriod, type DashboardRest, type DashboardServed, type PrescriptionSummaryItem } from "./DashboardView";

/**
 * The dashboard, rendered on the server with every figure it opens with: the default period ("All Time"), the
 * branch list, and the orders, lab jobs and prescriptions of the moment. Each request is the one the browser
 * would make (DashboardView), scoped to the person's branch and report branch from their cookies.
 */
export default async function DashboardPage() {
  const session = await getServerSession();
  const role = session?.user.role ?? null;
  const seesReports = !!role && role !== "CASHIER";
  const { start, end } = getDateRangeBounds("all", thisMonthKey());
  const at = periodEndpoints(start, end);
  const report = { report: true };

  const [branches, sales, trend, customers, counters, settings, orders, labJobs, prescriptions] = await Promise.all([
    serverGet<BranchesResponse>(getLocations, BRANCHES_ENDPOINT),
    seesReports ? serverGet<{ data: SalesReportData }>(getSales, at.sales) : null,
    seesReports ? serverGet<{ data: RevenueTrendData[] }>(getRevenue, at.trend) : null,
    seesReports ? serverGet<{ data: CustomerReportData }>(getCustomers, at.customers) : null,
    seesReports ? serverGet<CountersResponse>(getCounters, at.counters) : null,
    seesReports ? serverGet<{ data: ApiSettings }>(getSettings, "/settings") : null,
    serverGet<{ data: unknown; meta?: { totalRecords?: number } }>(getInvoices, invoicesEndpoint({ limit: 5, sortBy: "date", sortDirection: "desc" }), report),
    serverGet<{ data: { byStatus: Record<string, number> } }>(getLabJobs, "/lab-jobs?summary=1", report),
    serverGet<{ data: PrescriptionSummaryItem[] }>(getPrescriptions, "/prescriptions?limit=4", report),
  ]);
  // Low stock is only asked for when the alerts are on in Settings, as in the browser.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lowStock = seesReports && settings && settings.data.data?.lowStockAlerts !== false ? await serverGet<{ data: any[] }>(getLowStock, "/reports/low-stock") : null;

  const served: DashboardServed = {
    role,
    reportBranch: await getServerReportBranch(),
    branches,
    period: session ? await envelope<DashboardPeriod>({ sales: sales?.data.data ?? null, trend: trend?.data.data ?? [], customers: customers?.data.data ?? null }) : null,
    rest: session && orders && labJobs && prescriptions
      ? await envelope<DashboardRest>({
          lowStock: lowStock ? lowStock.data.data || [] : null,
          orders: readOrdersPage(orders.data).data,
          labCounts: labJobs.data.data?.byStatus || {},
          prescriptions: (prescriptions.data.data || []).slice(0, 4),
        })
      : null,
    counters,
  };
  return <DashboardView served={served} />;
}
