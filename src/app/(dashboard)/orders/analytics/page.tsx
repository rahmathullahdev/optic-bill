"use client";

import { useEffect, useState, useMemo } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { useFetch } from "@/hooks/useApi";
import type { OrderAnalytics } from "@/lib/invoices/analytics";
import { DateRange } from "react-day-picker";

import { OrdersAnalyticsCards } from "@/components/orders/analytics/OrdersAnalyticsCards";
import dynamic from "next/dynamic";
import type { RevenueDataPoint } from "@/components/orders/analytics/RevenueChart";
import type { PaymentStatusDataPoint } from "@/components/orders/analytics/PaymentStatusChart";

const RevenueChart = dynamic(() => import("@/components/orders/analytics/RevenueChart").then(m => m.RevenueChart), { ssr: false });
const PaymentStatusChart = dynamic(() => import("@/components/orders/analytics/PaymentStatusChart").then(m => m.PaymentStatusChart), { ssr: false });
import { TopCustomersTable, TopCustomer } from "@/components/orders/analytics/TopCustomersTable";
import { OrderAnalyticsFilters } from "@/components/orders/analytics/OrderAnalyticsFilters";
import { format, startOfDay, endOfDay } from "date-fns";
import { toast } from "sonner";
import { OpticsLoader } from "@/components/ui/optics-loader";

export default function OrderAnalyticsPage() {
  // Filters
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Worked out over every order by the server; only the figures come back.
  const query = new URLSearchParams({ paymentStatus: statusFilter, tz: String(new Date().getTimezoneOffset()) });
  if (dateRange?.from) query.set("from", startOfDay(dateRange.from).toISOString());
  if (dateRange?.from && dateRange.to) query.set("to", endOfDay(dateRange.to).toISOString());
  const { data: response, isLoading, error } = useFetch<{ success: boolean; data: OrderAnalytics }>(`/invoices/analytics?${query}`);
  useEffect(() => {
    if (error) toast.error("Failed to load analytics data");
  }, [error]);
  const analytics = response?.data;

  const kpiData = analytics?.kpis || { totalOrders: 0, totalRevenue: 0, paidInvoices: 0, pendingInvoices: 0, overdueInvoices: 0 };

  const revenueData = useMemo<RevenueDataPoint[]>(
    () => (analytics?.revenueByDay || []).map(({ day, revenue }) => ({ date: format(new Date(`${day}T12:00:00`), "MMM dd, yyyy"), revenue })),
    [analytics]
  );

  const paymentStatusData = useMemo<PaymentStatusDataPoint[]>(() => {
    const counts = analytics?.paymentStatus || { PAID: 0, PARTIAL: 0, UNPAID: 0 };
    return [
      { name: "Paid", value: counts.PAID, color: "#10b981" },
      { name: "Partial", value: counts.PARTIAL, color: "#f59e0b" },
      { name: "Unpaid", value: counts.UNPAID, color: "#ef4444" },
    ].filter(d => d.value > 0);
  }, [analytics]);

  const topCustomers: TopCustomer[] = analytics?.topCustomers || [];

  const handleExport = async () => {
    try {
      const start = dateRange?.from ? dateRange.from.toISOString() : undefined;
      const end = dateRange?.to ? dateRange.to.toISOString() : undefined;
      const { ExportService } = await import("@/services/export.service");
      await ExportService.exportSalesCsv(start, end, statusFilter !== "ALL" ? statusFilter : undefined);
      toast.success("Analytics report exported");
    } catch {
      toast.error("Failed to export analytics report");
    }
  };

  return (
    <PageContainer title="Analytics Dashboard" description="Key metrics and insights for your orders and revenue.">
      <ProductHeader title="Order Analytics" />
      
      <div className="mt-6 space-y-6">
        <OrderAnalyticsFilters 
          dateRange={dateRange}
          setDateRange={setDateRange}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          onExport={handleExport}
        />

        {isLoading ? (
          <div className="flex justify-center items-center p-20">
            <OpticsLoader size="lg" />
          </div>
        ) : (
          <div className="flex flex-col gap-6 font-sans pb-10">
            <OrdersAnalyticsCards data={kpiData} />
            
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <RevenueChart data={revenueData} />
              <PaymentStatusChart data={paymentStatusData} />
            </div>
            
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <TopCustomersTable customers={topCustomers} />
              
              <div className="col-span-1 bg-card p-6 rounded-lg border border-border shadow-sm">
                <h2 className="text-lg font-semibold mb-4 text-foreground border-b border-border pb-2">Analytics Summary</h2>
                <div className="space-y-4 text-sm text-muted-foreground">
                  <p>
                    <strong className="text-foreground">Conversion Note:</strong> Filtered data represents {kpiData.totalOrders} out of {analytics?.allOrders ?? 0} total orders.
                  </p>
                  <p>
                    <strong className="text-foreground">Highest Revenue Day:</strong>{" "}
                    {revenueData.length > 0 ? revenueData.reduce((prev, current) => (prev.revenue > current.revenue) ? prev : current).date : "N/A"}
                  </p>
                  <p>
                    <strong className="text-foreground">Overdue Risk:</strong>{" "}
                    {kpiData.totalOrders > 0 ? ((kpiData.overdueInvoices / kpiData.totalOrders) * 100).toFixed(1) : 0}% of filtered invoices are overdue.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageContainer>
  );
}

