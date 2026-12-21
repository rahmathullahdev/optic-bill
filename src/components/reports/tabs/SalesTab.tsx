"use client";

import { ReportCard } from "@/components/reports/ReportCard";
import { DollarSign, TrendingUp, Receipt } from "lucide-react";
import { ReportService, SalesReportData, RevenueTrendData } from "@/services/report.service";
import { RevenueLineChart, TopProductsPieChart } from "@/components/charts/lazy";
import { formatCurrency } from "@/lib/utils";
import { useInstantLoad } from "@/hooks/useApi";
import { ReportSkeleton } from "@/components/shared/Skeletons";

/** This month's sales and daily revenue; also asked for when the Reports link is pointed at (lib/warm-routes). */
export async function loadSalesTab(): Promise<{ sales: SalesReportData; trend: RevenueTrendData[] }> {
  // Get first day of current month as default start date
  const startDate = new Date();
  startDate.setDate(1);
  startDate.setHours(0, 0, 0, 0);
  const [sales, trend] = await Promise.all([
    ReportService.getSalesReport(startDate.toISOString(), new Date().toISOString()),
    ReportService.getRevenueTrend(startDate.toISOString(), new Date().toISOString(), "daily"),
  ]);
  return { sales, trend };
}

export function SalesTab() {
  // Shows last time's figures at once while this month's load (lib/browser-store).
  const { data, isLoading: loading } = useInstantLoad("reports:sales:month", loadSalesTab);
  const salesData = data?.sales ?? null;
  const trendData = data?.trend ?? [];

  if (loading) return <ReportSkeleton />;

  if (!salesData) {
    return <div className="p-4 text-center text-muted-foreground">Failed to load sales data.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <ReportCard 
          title="Total Revenue" 
          value={formatCurrency(salesData.kpis.revenue)} 
          icon={DollarSign}
          description="Current Month"
        />
        <ReportCard 
          title="Total Sales Value" 
          value={formatCurrency(salesData.kpis.totalSales)} 
          icon={TrendingUp}
          description="Current Month"
        />
        <ReportCard 
          title="Average Order Value" 
          value={formatCurrency(Math.round(salesData.kpis.averageInvoiceValue))} 
          icon={Receipt}
          description="Current Month"
        />
        <ReportCard 
          title="Unpaid Invoices" 
          value={salesData.kpis.unpaidInvoices.toString()} 
          icon={DollarSign}
          description="Current Month"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <RevenueLineChart data={trendData} />
        </div>
        <div>
          <TopProductsPieChart data={salesData.topProducts.map(p => ({ name: p.name, revenue: p.revenue }))} />
        </div>
      </div>
    </div>
  );
}
