"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NavLink as Link } from "@/components/layout/NavLink";
import { getDateRangeBounds, periodLabelOf, thisMonthKey, type TimeRangeKey } from "@/lib/dashboard/period";
import { useServed, type Served } from "@/lib/served";
import type { BranchesResponse } from "@/lib/locations";
import type { Role } from "@/lib/auth-context";
import {
  Users,
  FileText,
  Package,
  IndianRupee,
  Plus,
  FlaskConical,
  Stethoscope,
  TrendingUp,
  CheckCircle2,
  Clock,
  ArrowUpRight,
} from "lucide-react";

import { PageContainer } from "@/components/layout/PageContainer";
import { StoreCounters } from "@/components/dashboard/StoreCounters";
import { ReportBranchScope } from "@/components/reports/ReportBranchScope";
import { useAuth } from "@/lib/auth-context";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { OrderTable } from "@/components/orders/OrderTable";
import type { RevenueDataPoint } from "@/components/orders/analytics/RevenueChart";
import type { PaymentStatusDataPoint } from "@/components/orders/analytics/PaymentStatusChart";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OpticsLoader } from "@/components/ui/optics-loader";

import {
  ReportService,
  SalesReportData,
  CustomerReportData,
  RevenueTrendData,
} from "@/services/report.service";
import { SettingsService } from "@/services/settings.service";
import { OrderService } from "@/services/order.service";
import { fetchClient } from "@/lib/api-client";
import { ApiInvoice } from "@/types/order";
import { formatCurrency } from "@/lib/utils";
// The chart library is large: the charts load after the rest of the dashboard is on screen.
import { RevenueChart, PaymentStatusChart } from "@/components/charts/lazy";

export interface PrescriptionSummaryItem {
  id: string | number;
  prescriptionNumber?: string;
  patientName?: string;
  prescriptionType?: string;
  createdAt?: string;
}

/** The figures for the chosen period (the default "All Time" when rendered on the server). */
export type DashboardPeriod = { sales: SalesReportData | null; trend: RevenueTrendData[]; customers: CustomerReportData | null };
/** Everything on the dashboard that does not depend on the period. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DashboardRest = { lowStock: any[] | null; orders: ApiInvoice[]; labCounts: Record<string, number>; prescriptions: PrescriptionSummaryItem[] };

export interface DashboardServed {
  /** Who the server rendered for, so the right layout shows before the browser has read its session. */
  role: Role | null;
  /** The report branch the server rendered for ('' for all). */
  reportBranch: string;
  branches: Served<BranchesResponse> | null;
  period: Served<DashboardPeriod> | null;
  rest: Served<DashboardRest> | null;
  /** The counters card for "All Time", streamed by the server after the rest of the page (page.tsx). */
  countersSlot: ReactNode | null;
}

function Dashboard({ servedRole, servedPeriod, servedRest, countersSlot }: { servedRole: Role | null; servedPeriod: Served<DashboardPeriod> | null; servedRest: Served<DashboardRest> | null; countersSlot: ReactNode | null }) {
  const [timeRange, setTimeRange] = useState<TimeRangeKey>("all");
  const [pickedMonth, setPickedMonth] = useState(thisMonthKey);
  const { user } = useAuth();
  const role = user?.role ?? servedRole;
  /** Cashiers may not open sales, customer and stock reports, so those cards are left out for them. */
  const seesReports = !!role && role !== "CASHIER";
  // Figures the server rendered the page with (lib/served); their first load in the browser is skipped.
  const { data: firstPeriod, fresh: freshPeriod } = useServed(servedPeriod);
  const { data: firstRest, fresh: freshRest } = useServed(servedRest);
  const skipPeriod = useRef(freshPeriod);
  const skipRest = useRef(freshRest);
  const bounds = useMemo(() => getDateRangeBounds(timeRange, pickedMonth), [timeRange, pickedMonth]);
  const [salesData, setSalesData] = useState<SalesReportData | null>(firstPeriod?.sales ?? null);
  const [trendData, setTrendData] = useState<RevenueTrendData[]>(firstPeriod?.trend ?? []);
  const [customerData, setCustomerData] = useState<CustomerReportData | null>(firstPeriod?.customers ?? null);
  /** Null when the alerts are switched off in Settings, or this person may not see stock reports. */
  const [lowStock, setLowStock] = useState<any[] | null>(firstRest?.lowStock ?? null);
  const [recentOrders, setRecentOrders] = useState<ApiInvoice[]>(firstRest?.orders ?? []);
  /** How many lab jobs there are of each status. */
  const [labCounts, setLabCounts] = useState<Record<string, number>>(firstRest?.labCounts ?? {});
  const [recentPrescriptions, setRecentPrescriptions] = useState<PrescriptionSummaryItem[]>(firstRest?.prescriptions ?? []);
  const [loadingPeriod, setLoadingPeriod] = useState(!firstPeriod);
  const [loadingRest, setLoadingRest] = useState(!firstRest);
  const isLoading = loadingPeriod || loadingRest;
  // The whole-page loader is for the first figures only. Once any have shown, they stay while fresher ones are
  // on the way (a period change, or a return to the page from the router's cache), with a note in the action bar.
  const [shownFigures, setShownFigures] = useState(!isLoading);
  if (!isLoading && !shownFigures) setShownFigures(true);

  // Figures for the chosen period: loaded again whenever the period changes.
  useEffect(() => {
    if (skipPeriod.current) {
      skipPeriod.current = false;
      return;
    }
    let active = true;
    const fetchPeriod = async () => {
      setLoadingPeriod(true);
      const { start, end } = bounds;
      const [fetchedSales, fetchedTrend, fetchedCustomers] = await Promise.allSettled([
        seesReports ? ReportService.getSalesReport(start, end) : null,
        seesReports ? ReportService.getRevenueTrend(start, end, "daily") : [],
        seesReports ? ReportService.getCustomerReport("all", "all", start, end) : null,
      ]);
      if (!active) return;
      if (fetchedSales.status === "fulfilled") setSalesData(fetchedSales.value);
      if (fetchedTrend.status === "fulfilled") setTrendData(fetchedTrend.value || []);
      if (fetchedCustomers.status === "fulfilled") setCustomerData(fetchedCustomers.value);
      setLoadingPeriod(false);
    };
    void fetchPeriod();
    return () => {
      active = false;
    };
  }, [bounds, seesReports]);

  // Everything that does not depend on the period: loaded once.
  useEffect(() => {
    if (skipRest.current) {
      skipRest.current = false;
      return;
    }
    let active = true;
    const fetchCurrent = async () => {
      setLoadingRest(true);
      // Low stock is only asked for when the alerts are on in Settings.
      const lowStockRequest = seesReports
        ? SettingsService.getSettings()
            .catch(() => null)
            .then((settings) => (settings?.lowStockAlerts === false ? null : ReportService.getLowStockReport().then((rows) => rows || [])))
        : Promise.resolve(null);
      const [fetchedLowStock, fetchedOrders, fetchedLabJobs, fetchedPrescriptions] = await Promise.allSettled([
        lowStockRequest,
        OrderService.getOrders({ limit: 5, sortBy: "date", sortDirection: "desc" }, { reportBranch: true }),
        fetchClient<{ success: boolean; data: { byStatus: Record<string, number> } }>("/lab-jobs?summary=1", { reportBranch: true }),
        fetchClient<{ success: boolean; data: PrescriptionSummaryItem[] }>("/prescriptions?limit=4", { reportBranch: true }),
      ]);
      if (!active) return;
      setLowStock(fetchedLowStock.status === "fulfilled" ? fetchedLowStock.value : null);
      if (fetchedOrders.status === "fulfilled") setRecentOrders(fetchedOrders.value?.data || []);
      if (fetchedLabJobs.status === "fulfilled") setLabCounts(fetchedLabJobs.value?.data?.byStatus || {});
      if (fetchedPrescriptions.status === "fulfilled") {
        setRecentPrescriptions((fetchedPrescriptions.value?.data || []).slice(0, 4));
      }
      setLoadingRest(false);
    };
    void fetchCurrent();
    return () => {
      active = false;
    };
  }, [seesReports]);

  const revenueChartData = useMemo<RevenueDataPoint[]>(
    () =>
      (trendData || []).map((item) => ({
        date: item.label,
        revenue: item.sales,
      })),
    [trendData]
  );

  const paymentStatusData = useMemo<PaymentStatusDataPoint[]>(() => {
    const kpis = salesData?.kpis;
    if (!kpis) return [];
    return [
      { name: "Paid", value: kpis.paidInvoices || 0, color: "#10b981" },
      { name: "Partial", value: kpis.partialInvoices || 0, color: "#f59e0b" },
      { name: "Unpaid", value: kpis.unpaidInvoices || 0, color: "#ef4444" },
    ].filter((d) => d.value > 0);
  }, [salesData]);

  const labStats = useMemo(() => {
    const counts = { pending: 0, inProgress: 0, ready: 0, delivered: 0 };
    for (const [s, n] of Object.entries(labCounts)) {
      if (s === "CANCELLED") continue;
      if (s === "PENDING") counts.pending += n;
      else if (s === "READY") counts.ready += n;
      else if (s === "DELIVERED") counts.delivered += n;
      // Sent to lab, processing or received back.
      else counts.inProgress += n;
    }
    return {
      ...counts,
      total: counts.pending + counts.inProgress + counts.ready + counts.delivered,
      active: counts.pending + counts.inProgress,
    };
  }, [labCounts]);

  const periodLabel = periodLabelOf(timeRange, pickedMonth);

  const description = seesReports ? "Executive overview of store revenue, billing, prescriptions, lab jobs, and stock." : "Lab jobs, recent prescriptions and the latest bills.";

  const actionBar = (
    <div className="flex flex-wrap items-center gap-2">
      {seesReports && <Select
        value={timeRange}
        onValueChange={(val) => val && setTimeRange(val as TimeRangeKey)}
      >
        <SelectTrigger className="w-[145px] bg-card">
          <SelectValue placeholder="Period" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Time</SelectItem>
          <SelectItem value="month">This Month</SelectItem>
          <SelectItem value="30d">Last 30 Days</SelectItem>
          <SelectItem value="today">Today</SelectItem>
          <SelectItem value="pick">Choose Month</SelectItem>
        </SelectContent>
      </Select>}
      {timeRange === "pick" && <Input type="month" aria-label="Month" className="w-[160px] bg-card" value={pickedMonth} onChange={(e) => e.target.value && setPickedMonth(e.target.value)} />}
      {isLoading && shownFigures && <span className="text-xs text-muted-foreground" role="status">Updating…</span>}

      <Button asChild size="default" className="gap-1.5">
        <Link href="/orders/create">
          <Plus className="h-4 w-4" />
          New Invoice
        </Link>
      </Button>
      <Button asChild variant="outline" size="default" className="gap-1.5">
        <Link href="/prescriptions/new">
          <Stethoscope className="h-4 w-4" />
          New Rx
        </Link>
      </Button>
      <Button asChild variant="outline" size="default" className="gap-1.5 hidden sm:inline-flex">
        <Link href="/lab-jobs/new">
          <FlaskConical className="h-4 w-4" />
          Lab Job
        </Link>
      </Button>
    </div>
  );

  if (isLoading && !shownFigures) {
    return (
      <PageContainer
        title="Dashboard"
        description={description}
        action={actionBar}
      >
        <div className="flex justify-center items-center py-24">
          <OpticsLoader size="lg" label="Loading ERP dashboard..." />
        </div>
      </PageContainer>
    );
  }

  const totalInvoices = salesData?.kpis?.totalInvoices || 0;
  const paidInvoices = salesData?.kpis?.paidInvoices || 0;
  const pendingInvoices =
    (salesData?.kpis?.unpaidInvoices || 0) + (salesData?.kpis?.partialInvoices || 0);
  const topProducts = (salesData?.topProducts || []).slice(0, 5);

  return (
    <PageContainer
      title="Dashboard"
      description={description}
      action={actionBar}
    >
      {/* Row 1: Executive KPI Cards */}
      {seesReports && <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/reports/sales"
          className="group bg-card border border-border/80 rounded-xl p-5 flex items-start justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200"
        >
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Revenue ({periodLabel})
            </p>
            <p className="text-2xl font-bold tracking-tight text-foreground">
              {formatCurrency(salesData?.kpis?.revenue || 0)}
            </p>
            <p className="text-xs text-muted-foreground">
              Avg order {formatCurrency(salesData?.kpis?.averageInvoiceValue || 0)}
            </p>
          </div>
          <div className="bg-primary/10 ring-1 ring-primary/15 p-2.5 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <IndianRupee className="h-5 w-5" />
          </div>
        </Link>

        <Link
          href="/orders"
          className="group bg-card border border-border/80 rounded-xl p-5 flex items-start justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200"
        >
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Invoices ({periodLabel})
            </p>
            <p className="text-2xl font-bold tracking-tight text-foreground">{totalInvoices}</p>
            <p className="text-xs text-muted-foreground">
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {paidInvoices} paid
              </span>
              {" • "}
              <span>{pendingInvoices} pending</span>
            </p>
          </div>
          <div className="bg-primary/10 ring-1 ring-primary/15 p-2.5 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <FileText className="h-5 w-5" />
          </div>
        </Link>

        <Link
          href="/customers"
          className="group bg-card border border-border/80 rounded-xl p-5 flex items-start justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200"
        >
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Customers
            </p>
            <p className="text-2xl font-bold tracking-tight text-foreground">
              {customerData?.kpis?.totalCustomers || 0}
            </p>
            <p className="text-xs text-muted-foreground">
              {customerData?.kpis?.newCustomers || 0} new •{" "}
              {customerData?.kpis?.retentionRate ?? 0}% retention
            </p>
          </div>
          <div className="bg-primary/10 ring-1 ring-primary/15 p-2.5 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <Users className="h-5 w-5" />
          </div>
        </Link>

        <Link
          href="/lab-jobs"
          className="group bg-card border border-border/80 rounded-xl p-5 flex items-start justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200"
        >
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Lab Jobs Queue
            </p>
            <p className="text-2xl font-bold tracking-tight text-foreground">{labStats.active}</p>
            <p className="text-xs text-muted-foreground">
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {labStats.ready} ready
              </span>
              {" • "}
              <span>{labStats.total} total</span>
            </p>
          </div>
          <div className="bg-primary/10 ring-1 ring-primary/15 p-2.5 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <FlaskConical className="h-5 w-5" />
          </div>
        </Link>
      </div>}

      {/* The server-streamed card stands for "All Time"; any other period is loaded here. */}
      {seesReports && (timeRange === "all" && countersSlot ? countersSlot : <StoreCounters start={bounds.start} end={bounds.end} periodLabel={periodLabel} />)}

      {/* Row 2: Revenue & Payment Charts */}
      {seesReports && <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <RevenueChart data={revenueChartData} />
        <PaymentStatusChart data={paymentStatusData} />
      </div>}

      {/* Row 3: Optical Store Operations Snapshot */}
      <div className={`grid grid-cols-1 gap-6 ${seesReports ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {/* Lab Jobs Pipeline */}
        <SectionCard
          title="Lab Jobs Pipeline"
          description="Live status of optical lab orders."
          action={
            <Link
              href="/lab-jobs"
              className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
            >
              Open Lab &rarr;
            </Link>
          }
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-border/70">
              <div className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-amber-500" />
                <span className="text-sm font-medium">Pending / Queue</span>
              </div>
              <Badge variant="secondary">{labStats.pending}</Badge>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-border/70">
              <div className="flex items-center gap-2.5">
                <FlaskConical className="h-4 w-4 text-blue-500" />
                <span className="text-sm font-medium">At Lab / In Progress</span>
              </div>
              <Badge variant="secondary">{labStats.inProgress}</Badge>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50 border border-border/70">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                <span className="text-sm font-medium">Ready for Pickup</span>
              </div>
              <Badge variant="secondary">{labStats.ready}</Badge>
            </div>
            <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
              <span>Completed / Delivered</span>
              <span className="font-semibold text-foreground">{labStats.delivered}</span>
            </div>
          </div>
        </SectionCard>

        {/* Top Selling Products */}
        {seesReports && <SectionCard
          title="Top Selling Products"
          description={`Best performers (${periodLabel}).`}
          action={
            <Link
              href="/reports/inventory"
              className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
            >
              Inventory &rarr;
            </Link>
          }
        >
          {topProducts.length > 0 ? (
            <div className="space-y-3">
              {topProducts.map((product, idx) => (
                <div
                  key={product.id || idx}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-muted/40 border border-border/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-xs font-semibold text-primary">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {product.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {product.unitsSold} units sold
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-semibold text-foreground whitespace-nowrap">
                    {formatCurrency(product.revenue)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
              <TrendingUp className="h-8 w-8 mb-2 opacity-25" />
              <p className="text-sm">No product sales recorded in this period.</p>
            </div>
          )}
        </SectionCard>}

        {/* Recent Prescriptions */}
        <SectionCard
          title="Recent Prescriptions"
          description="Latest patient eye exams."
          action={
            <Link
              href="/prescriptions"
              className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
            >
              All Rx &rarr;
            </Link>
          }
        >
          {recentPrescriptions.length > 0 ? (
            <div className="space-y-3">
              {recentPrescriptions.map((rx) => (
                <Link
                  key={rx.id}
                  href={`/prescriptions/${rx.id}`}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-muted/40 border border-border/60 hover:border-primary/30 hover:bg-muted/70 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {rx.patientName || "Patient"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {rx.prescriptionNumber || `Rx #${rx.id}`}
                      {rx.createdAt
                        ? ` • ${new Date(rx.createdAt).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant="outline" className="text-[11px]">
                      {rx.prescriptionType === "CONTACT_LENS" ? "Contact" : "Eyewear"}
                    </Badge>
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
              <Stethoscope className="h-8 w-8 mb-2 opacity-25" />
              <p className="text-sm">No prescriptions recorded yet.</p>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Row 4: Recent Invoices & Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className={`min-w-0 ${lowStock ? "lg:col-span-2" : "lg:col-span-3"}`}>
          <SectionCard
            title="Recent Activity"
            description="Latest invoices and counter transactions."
            action={
              <Link
                href="/orders"
                className="text-sm font-medium text-primary hover:underline whitespace-nowrap"
              >
                View all &rarr;
              </Link>
            }
          >
            {recentOrders && recentOrders.length > 0 ? (
              <OrderTable
                orders={recentOrders}
                sortBy="date"
                sortDirection="desc"
                onSort={() => {}}
              />
            ) : (
              <div className="p-8 text-center text-muted-foreground">No recent orders found.</div>
            )}
          </SectionCard>
        </div>

        {lowStock && <div className="lg:col-span-1 min-w-0">
          <SectionCard
            title="Low Stock Alerts"
            description="Products that need restocking."
            action={
              lowStock.length > 0 ? (
                <span className="text-xs font-medium text-destructive bg-destructive/10 px-2.5 py-1 rounded-full whitespace-nowrap">
                  {lowStock.length} alerts
                </span>
              ) : null
            }
          >
            <div className="space-y-3">
              {lowStock && lowStock.length > 0 ? (
                lowStock.slice(0, 5).map((item, i) => (
                  <div
                    key={item.id || i}
                    className="flex items-center justify-between gap-3 p-3 bg-muted/60 rounded-md border border-border"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 bg-background rounded-md flex items-center justify-center border border-border shrink-0">
                        <Package className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground truncate">
                          {item.name || "Product"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Stock: {item.stock ?? 0} left (Min:{" "}
                          {item.minStockAlert ?? 5})
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-destructive bg-destructive/10 px-2 py-1 rounded shrink-0">
                      {(item.stock ?? 0) <= 0 ? "Out" : "Low"}
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-4 text-center text-muted-foreground border border-border rounded-md bg-muted/50">
                  All products are well stocked.
                </div>
              )}
            </div>
            {lowStock && lowStock.length > 0 && (
              <div className="mt-4 pt-3 border-t border-border flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Showing {Math.min(5, lowStock.length)} of {lowStock.length}
                </span>
                <Link
                  href="/inventory/alerts"
                  className="text-sm font-medium text-primary hover:underline whitespace-nowrap"
                >
                  View all alerts &rarr;
                </Link>
              </div>
            )}
          </SectionCard>
        </div>}
      </div>
    </PageContainer>
  );
}

/** The dashboard; page.tsx renders it on the server with its figures already loaded. */
export function DashboardView({ served }: { served: DashboardServed }) {
  return (
    <ReportBranchScope initialBranch={served.reportBranch} servedBranches={served.branches}>
      <Dashboard servedRole={served.role} servedPeriod={served.period} servedRest={served.rest} countersSlot={served.countersSlot} />
    </ReportBranchScope>
  );
}
