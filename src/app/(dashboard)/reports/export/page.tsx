"use client";

import { useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { ReportExportSelector, ReportType } from "@/components/reports/export/ReportExportSelector";
import { ExportConfigPanel } from "@/components/reports/export/ExportConfigPanel";
import { ExportHistoryTable, ExportRecord } from "@/components/reports/export/ExportHistoryTable";
import { DateRange } from "react-day-picker";
import { toast } from "sonner";
import { format } from "date-fns";
import { ExportService } from "@/services/export.service";


export default function UnifiedExportCenterPage() {
  const [selectedReport, setSelectedReport] = useState<ReportType>("sales");
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  
  // Lazy initializer reads localStorage once on mount — no extra render needed
  const [history, setHistory] = useState<ExportRecord[]>(() => {
    try {
      const saved = localStorage.getItem("billing_optics_export_history");
      return saved ? (JSON.parse(saved) as ExportRecord[]) : [];
    } catch {
      return [];
    }
  });



  const saveHistory = (newHistory: ExportRecord[]) => {
    setHistory(newHistory);
    localStorage.setItem("billing_optics_export_history", JSON.stringify(newHistory));
  };

  const generateReportName = (type: string) => {
    switch(type) {
      case "sales": return "Sales Analysis Report";
      case "inventory": return "Inventory & Stock Report";
      case "customers": return "Customer Insights Report";
      case "financial": return "Financial Ledger Report";
      default: return "Custom Report";
    }
  };

  const getFormatDateRange = () => {
    if (!dateRange?.from) return "All Time";
    if (!dateRange.to) return format(dateRange.from, "MMM d, yyyy");
    return `${format(dateRange.from, "MMM d, yyyy")} - ${format(dateRange.to, "MMM d, yyyy")}`;
  };

  const runExport = async (type: ReportType, from = dateRange?.from, to = dateRange?.to) => {
    const start = from ? format(from, "yyyy-MM-dd") : undefined;
    const end = to ? format(to, "yyyy-MM-dd") : undefined;
    if (type === "sales") await ExportService.exportSalesCsv(start, end);
    else if (type === "inventory") await ExportService.exportInventoryCsv();
    else if (type === "customers") await ExportService.exportCustomersCsv(start, end);
    else await ExportService.exportPaymentsCsv(start, end);
  };

  const handleDownloadNow = async () => {
    setIsLoading(true);
    try {
      await runExport(selectedReport);

      const newRecord: ExportRecord = {
        id: crypto.randomUUID(),
        type: generateReportName(selectedReport),
        dateRange: selectedReport === "inventory" ? "Stock now" : getFormatDateRange(),
        from: dateRange?.from?.toISOString(),
        to: dateRange?.to?.toISOString(),
        createdAt: new Date().toISOString(),
      };

      saveHistory([newRecord, ...history]);
      toast.success(`Downloaded ${generateReportName(selectedReport)}.`);
    } catch {
      toast.error("Failed to download report.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteHistory = (id: string) => {
    saveHistory(history.filter(r => r.id !== id));
    toast.success("Report removed from history.");
  };

  const handleReDownload = async (id: string) => {
    const record = history.find(r => r.id === id);
    if (!record) return;
    const type: ReportType = record.type.includes("Sales")
      ? "sales"
      : record.type.includes("Inventory")
        ? "inventory"
        : record.type.includes("Customer")
          ? "customers"
          : "financial";
    try {
      // The same dates as the first time.
      await runExport(type, record.from ? new Date(record.from) : undefined, record.to ? new Date(record.to) : undefined);
      toast.success(`Downloaded ${record.type}`);
    } catch {
      toast.error("Failed to download report");
    }
  };

  return (
    <PageContainer title="Report Export Center" description="Download sales, stock, customer and payment lists for Excel.">
      <ProductHeader title="Export Center" />
      
      <div className="mt-6 grid grid-cols-1 xl:grid-cols-3 gap-8 pb-10">
        
        {/* Left Column: Configuration */}
        <div className="xl:col-span-2 space-y-6">
          <div>
            <h3 className="text-lg font-medium mb-3">1. Select Report Type</h3>
            <ReportExportSelector 
              selected={selectedReport} 
              onSelect={setSelectedReport} 
            />
          </div>

          <div className="pt-4 border-t print:hidden">
            <h3 className="text-lg font-medium mb-3">Recent Exports</h3>
            <ExportHistoryTable 
              history={history} 
              onDownload={handleReDownload} 
              onDelete={handleDeleteHistory} 
            />
          </div>
        </div>

        {/* Right Column: Actions */}
        <div className="xl:col-span-1 print:hidden">
          <h3 className="text-lg font-medium mb-3">2. Choose Dates & Download</h3>
          <ExportConfigPanel 
            dateRange={dateRange}
            setDateRange={setDateRange}
            undated={selectedReport === "inventory"}
            onDownloadNow={handleDownloadNow}
            isLoading={isLoading}
          />
        </div>
      </div>
    </PageContainer>
  );
}
