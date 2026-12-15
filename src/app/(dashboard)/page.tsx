"use client";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { OrderTable } from "@/components/orders/OrderTable";
import { Users, FileText, Package, IndianRupee } from "lucide-react";
import { ReportService, SalesReportData, CustomerReportData } from "@/services/report.service";
import { OrderService } from "@/services/order.service";
import { ApiInvoice } from "@/types/order";
import { formatCurrency } from "@/lib/utils";
import { startOfMonth, endOfMonth } from "date-fns";
import Link from "next/link";
import { OpticsLoader } from "@/components/ui/optics-loader";

export default function DashboardPage() {
  const [salesData, setSalesData] = useState<SalesReportData | null>(null);
  const [customerData, setCustomerData] = useState<CustomerReportData | null>(null);
  const [lowStock, setLowStock] = useState<any[]>([]);
  const [recentOrders, setRecentOrders] = useState<ApiInvoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        setIsLoading(true);
        const today = new Date();
        const start = startOfMonth(today).toISOString();
        const end = endOfMonth(today).toISOString();

        const [fetchedSales, fetchedCustomers, fetchedLowStock, fetchedOrders] = await Promise.allSettled([
          ReportService.getSalesReport(start, end),
          ReportService.getCustomerReport("all", "all", start, end),
          ReportService.getLowStockReport(),
          OrderService.getOrders({ limit: 5, sortBy: "date", sortDirection: "desc" })
        ]);

        if (fetchedSales.status === "fulfilled") setSalesData(fetchedSales.value);
        if (fetchedCustomers.status === "fulfilled") setCustomerData(fetchedCustomers.value);
        if (fetchedLowStock.status === "fulfilled") setLowStock(fetchedLowStock.value || []);
        if (fetchedOrders.status === "fulfilled") setRecentOrders(fetchedOrders.value?.data || []);
      } catch (error) {
        console.error("Failed to fetch dashboard data:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  if (isLoading) {
    return (
      <PageContainer title="Dashboard" description="Overview of your business metrics and recent activity.">
        <div className="flex justify-center items-center p-20">
          <OpticsLoader size="lg" />
        </div>
      </PageContainer>
    );
  }

  // Calculate total products sold safely
  const totalProductsSold = salesData?.topProducts?.reduce((acc, p) => acc + (p.unitsSold || 0), 0) || 0;

  return (
    <PageContainer 
      title="Dashboard" 
      description="Overview of your business metrics and recent activity."
    >
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="group bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center gap-3 sm:space-x-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200">
          <div className="bg-primary/10 ring-1 ring-primary/15 p-3 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <IndianRupee className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Revenue (This Month)</p>
            <p className="text-2xl font-bold tracking-tight text-foreground mt-0.5">
              {formatCurrency(salesData?.kpis?.revenue || 0)}
            </p>
          </div>
        </div>

        <div className="group bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center gap-3 sm:space-x-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200">
          <div className="bg-primary/10 ring-1 ring-primary/15 p-3 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <FileText className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Invoices (This Month)</p>
            <p className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{salesData?.kpis?.totalInvoices || 0}</p>
          </div>
        </div>

        <div className="group bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center gap-3 sm:space-x-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200">
          <div className="bg-primary/10 ring-1 ring-primary/15 p-3 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">New Customers</p>
            <p className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{customerData?.kpis?.newCustomers || 0}</p>
          </div>
        </div>

        <div className="group bg-card border border-border/80 rounded-xl p-4 sm:p-5 flex items-center gap-3 sm:space-x-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-4px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md transition-all duration-200">
          <div className="bg-primary/10 ring-1 ring-primary/15 p-3 rounded-xl text-primary shrink-0 group-hover:bg-primary/15 transition-colors">
            <Package className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Products Sold (Top 5)</p>
            <p className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{totalProductsSold}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Recent Activity */}
        <div className="lg:col-span-2 min-w-0">
          <SectionCard
            title="Recent Activity"
            description="Latest invoices and transactions."
            action={
              <Link href="/orders" className="text-sm font-medium text-primary hover:underline whitespace-nowrap">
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

        {/* Low Stock Alerts */}
        <div className="lg:col-span-1 min-w-0">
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
                  <div key={item.id || i} className="flex items-center justify-between gap-3 p-3 bg-muted/60 rounded-md border border-border">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 bg-background rounded-md flex items-center justify-center border border-border shrink-0">
                        <Package className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground truncate">{item.name || "Product"}</p>
                        <p className="text-xs text-muted-foreground">
                          Stock: {item.stockQuantity ?? item.stock ?? 0} left (Min: {item.minStockAlert ?? 5})
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-destructive bg-destructive/10 px-2 py-1 rounded shrink-0">
                      {(item.stockQuantity ?? item.stock ?? 0) <= 0 ? "Out" : "Low"}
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
                <Link href="/inventory/alerts" className="text-sm font-medium text-primary hover:underline whitespace-nowrap">
                  View all alerts &rarr;
                </Link>
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </PageContainer>
  );
}
