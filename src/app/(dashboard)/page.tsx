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
import { Suspense } from "react";
import { envelope, serverGet } from "@/lib/server/api";
import type { Served } from "@/lib/served";
import { getServerReportBranch, getServerSession } from "@/lib/server/session";
import { getDateRangeBounds, periodEndpoints, periodLabelOf, thisMonthKey } from "@/lib/dashboard/period";
import { invoicesEndpoint, readOrdersPage } from "@/lib/orders/list";
import { BRANCHES_ENDPOINT, type BranchesResponse } from "@/lib/locations";
import { StoreCounters, StoreCountersLoading, type CountersResponse } from "@/components/dashboard/StoreCounters";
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

  // The counters are the slowest call on a cold server: they are started with the rest but awaited only in
  // their own slot (CountersSlot), so the page streams without them and they follow a moment later.
  const counters = seesReports ? serverGet<CountersResponse>(getCounters, at.counters).catch(() => null) : null;
  const [branches, sales, trend, customers, settings, lowStock, orders, labJobs, prescriptions] = await Promise.all([
    serverGet<BranchesResponse>(getLocations, BRANCHES_ENDPOINT),
    seesReports ? serverGet<{ data: SalesReportData }>(getSales, at.sales) : null,
    seesReports ? serverGet<{ data: RevenueTrendData[] }>(getRevenue, at.trend) : null,
    seesReports ? serverGet<{ data: CustomerReportData }>(getCustomers, at.customers) : null,
    seesReports ? serverGet<{ data: ApiSettings }>(getSettings, "/settings") : null,
    // Asked for with the rest rather than after Settings; left out below when the alerts are off there (rare).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    seesReports ? serverGet<{ data: any[] }>(getLowStock, "/reports/low-stock") : null,
    serverGet<{ data: unknown; meta?: { totalRecords?: number } }>(getInvoices, invoicesEndpoint({ limit: 5, sortBy: "date", sortDirection: "desc" }), report),
    serverGet<{ data: { byStatus: Record<string, number> } }>(getLabJobs, "/lab-jobs?summary=1", report),
    serverGet<{ data: PrescriptionSummaryItem[] }>(getPrescriptions, "/prescriptions?limit=4", report),
  ]);
  const lowStockOn = settings?.data.data?.lowStockAlerts !== false;
  const periodLabel = periodLabelOf("all", thisMonthKey());

  const served: DashboardServed = {
    role,
    reportBranch: await getServerReportBranch(),
    branches,
    period: session ? await envelope<DashboardPeriod>({ sales: sales?.data.data ?? null, trend: trend?.data.data ?? [], customers: customers?.data.data ?? null }) : null,
    rest: session && orders && labJobs && prescriptions
      ? await envelope<DashboardRest>({
          lowStock: lowStock && lowStockOn ? lowStock.data.data || [] : null,
          orders: readOrdersPage(orders.data).data,
          labCounts: labJobs.data.data?.byStatus || {},
          prescriptions: (prescriptions.data.data || []).slice(0, 4),
        })
      : null,
    countersSlot: counters ? (
      <Suspense fallback={<StoreCountersLoading periodLabel={periodLabel} />}>
        <CountersSlot load={counters} start={start} end={end} periodLabel={periodLabel} />
      </Suspense>
    ) : null,
  };
  return <DashboardView served={served} />;
}

/** The counters card once its call has answered; React streams it into the page in place of the loading frame. */
async function CountersSlot({ load, ...props }: { load: Promise<Served<CountersResponse> | null>; start?: string; end?: string; periodLabel: string }) {
  return <StoreCounters {...props} served={await load} />;
}
