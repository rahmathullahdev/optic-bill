"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { ExportService } from "@/services/export.service";
import { toast } from "sonner";

import { SalesTab } from "@/components/reports/tabs/SalesTab";
import { InventoryTab } from "@/components/reports/tabs/InventoryTab";
import { TaxesTab } from "@/components/reports/tabs/TaxesTab";
import { CustomersTab } from "@/components/reports/tabs/CustomersTab";
import { CategoriesTab } from "@/components/reports/tabs/CategoriesTab";
import { DuesTab } from "@/components/reports/tabs/DuesTab";
import { ClosingStockTab } from "@/components/reports/tabs/ClosingStockTab";
import { LossDamageTab } from "@/components/reports/tabs/LossDamageTab";
import { ProfitLossTab } from "@/components/reports/tabs/ProfitLossTab";
import { RegistersTab } from "@/components/reports/tabs/RegistersTab";
import { useAuth } from "@/lib/auth-context";
import Link from "next/link";

function ReportsDashboard() {
  const { user } = useAuth();
  const tab = useSearchParams().get("tab") || "sales";
  const isAdmin = user?.role === "ADMIN";
  const [exporting, setExporting] = useState(false);

  const handleExportAll = async () => {
    setExporting(true);
    try {
      await Promise.all([
        ExportService.exportSalesCsv(),
        ExportService.exportInventoryCsv(),
        ExportService.exportCustomersCsv(),
      ]);
      toast.success("Exported Sales, Inventory, and Customer reports.");
    } catch {
      toast.error("Failed to export one or more reports.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}>
      <PageContainer title="Reports & Analytics" description="View business performance and generate reports.">
        <ProductHeader title="Analytics Dashboard">
          <Button variant="outline" asChild><Link href="/reports/daily-statement">Daily Statement</Link></Button>
          <Button variant="outline" onClick={handleExportAll} disabled={exporting}>
            <Download className="mr-2 h-4 w-4" />
            {exporting ? "Exporting..." : "Export All"}
          </Button>
        </ProductHeader>

        <Tabs defaultValue={tab} className="space-y-6">
          <TabsList className="w-full justify-start overflow-x-auto bg-muted/50 border border-border h-12 p-1 [scrollbar-width:none]">
            <TabsTrigger value="sales" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Sales & Revenue</TabsTrigger>
            <TabsTrigger value="inventory" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Inventory</TabsTrigger>
            <TabsTrigger value="taxes" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">GST & Taxes</TabsTrigger>
            <TabsTrigger value="customers" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Customers</TabsTrigger>
            <TabsTrigger value="categories" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Categories</TabsTrigger>
            <TabsTrigger value="dues" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Dues &amp; Advances</TabsTrigger>
            <TabsTrigger value="closing-stock" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Closing Stock</TabsTrigger>
            <TabsTrigger value="loss-damage" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Loss &amp; Damage</TabsTrigger>
            <TabsTrigger value="registers" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Registers</TabsTrigger>
            {isAdmin && <TabsTrigger value="profit-loss" className="flex-none data-[state=active]:bg-background px-3 sm:px-6">Profit &amp; Loss</TabsTrigger>}
          </TabsList>

          <TabsContent value="sales" className="space-y-6">
            <SalesTab />
          </TabsContent>

          <TabsContent value="inventory" className="space-y-6">
            <InventoryTab />
          </TabsContent>

          <TabsContent value="taxes" className="space-y-6">
            <TaxesTab />
          </TabsContent>

          <TabsContent value="customers" className="space-y-6">
            <CustomersTab />
          </TabsContent>

          <TabsContent value="categories" className="space-y-6">
            <CategoriesTab />
          </TabsContent>

          <TabsContent value="dues" className="space-y-6">
            <DuesTab />
          </TabsContent>

          <TabsContent value="closing-stock" className="space-y-6">
            <ClosingStockTab />
          </TabsContent>

          <TabsContent value="loss-damage" className="space-y-6">
            <LossDamageTab />
          </TabsContent>

          <TabsContent value="registers" className="space-y-6"><RegistersTab /></TabsContent>

          {isAdmin && <TabsContent value="profit-loss" className="space-y-6"><ProfitLossTab /></TabsContent>}
        </Tabs>
      </PageContainer>
    </ProtectedRoute>
  );
}

export default function ReportsDashboardPage() {
  return <Suspense><ReportsDashboard /></Suspense>;
}
