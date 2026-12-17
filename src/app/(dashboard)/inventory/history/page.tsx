"use client";

import { useState, useEffect } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { StockHistoryTable } from "@/components/inventory/StockHistoryTable";
import { HistoryFilters } from "@/components/inventory/HistoryFilters";
import { StockPagination } from "@/components/inventory/StockPagination";
import { InventoryService, InventoryLedgerRecord } from "@/services/inventory.service";
import { toast } from "sonner";
import { exportToCSV } from "@/lib/export";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateRangeFields, datesFor } from "@/components/accounts/DateRange";
import { useBranches } from "@/hooks/useBranches";
import { PRODUCT_TYPES } from "@/lib/products/product-type";
import { Download } from "lucide-react";

export default function StockHistoryPage() {
  const [movements, setMovements] = useState<InventoryLedgerRecord[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  // Filters and Pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [types, setTypes] = useState<string[]>([]);
  const [productType, setProductType] = useState("all");
  const [branchId, setBranchId] = useState("all");
  const [dates, setDates] = useState(() => datesFor("all"));
  const { branches, several } = useBranches();
  const mainBranchId = branches.find((b) => !b.stockKey)?.id;
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      setIsLoading(true);
      setError(false);
      try {
        const response = await InventoryService.getHistory({
          page: currentPage,
          limit: pageSize,
          search: searchQuery,
          movementType: typeFilter === "all" ? undefined : typeFilter,
          productType,
          branchId,
          mainBranchId: mainBranchId === undefined ? undefined : String(mainBranchId),
          startDate: dates.startDate,
          endDate: dates.endDate,
        });
        if (isMounted) {
          setMovements(response.records);
          setTypes(response.types);
          setTotalItems(response.pagination.totalRecords);
        }
      } catch (err) {
        if (isMounted) setError(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    // Debounce search slightly
    const timer = setTimeout(() => {
      fetchData();
    }, 300);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [currentPage, pageSize, searchQuery, typeFilter, productType, branchId, mainBranchId, dates]);

  const totalPages = Math.ceil(totalItems / pageSize);

  const handlePageChange = (page: number) => setCurrentPage(page);
  
  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setCurrentPage(1);
  };

  const updateSearch = (val: string) => { setSearchQuery(val); setCurrentPage(1); };
  const updateTypeFilter = (val: string) => { setTypeFilter(val); setCurrentPage(1); };

  const handleExport = () => {
    if (movements.length === 0) {
      toast.info("No movement records to export.");
      return;
    }
    const rows = movements.map(m => ({
      date: new Date(m.createdAt).toLocaleString(),
      product: m.product?.name || m.productId,
      sku: m.product?.sku || "",
      movementType: m.movementType,
      quantityChange: m.quantityChange,
      notes: m.notes || "",
    }));
    exportToCSV(
      rows,
      [
        { header: "Date", key: "date" },
        { header: "Product", key: "product" },
        { header: "SKU", key: "sku" },
        { header: "Movement Type", key: "movementType" },
        { header: "Quantity", key: "quantityChange" },
        { header: "Notes", key: "notes" },
      ],
      `stock_history_${new Date().toISOString().split("T")[0]}`
    );
    toast.success("History exported successfully!");
  };

  return (
    <PageContainer title="Stock Movement History" description="Audit log of all inventory changes, additions, and reductions.">
      <ProductHeader title="History & Audit">
        <Button variant="outline" onClick={handleExport}>
          <Download className="mr-2 h-4 w-4" /> Export Report
        </Button>
      </ProductHeader>

      <div className="bg-card border border-border rounded-lg shadow-sm p-6 mt-6">
        <HistoryFilters 
          searchQuery={searchQuery}
          onSearchChange={updateSearch}
          typeFilter={typeFilter}
          onTypeFilterChange={updateTypeFilter}
          types={types}
        />
        <div className="-mt-2 mb-6 flex flex-wrap items-center gap-2">
          <Select value={productType} onValueChange={(v) => { setProductType(v || "all"); setCurrentPage(1); }}>
            <SelectTrigger id="movement-product-type" className="w-[180px]"><SelectValue>{PRODUCT_TYPES.find((t) => t.value === productType)?.label || "All product types"}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All product types</SelectItem>
              {PRODUCT_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {several && (
            <Select value={branchId} onValueChange={(v) => { setBranchId(v || "all"); setCurrentPage(1); }}>
              <SelectTrigger id="movement-branch" className="w-[180px]"><SelectValue>{branches.find((b) => String(b.id) === branchId)?.name || "All branches"}</SelectValue></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All branches</SelectItem>
                {branches.map((b) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <DateRangeFields value={dates} onChange={(d) => { setDates(d); setCurrentPage(1); }} allowAll />
        </div>

        {error ? (
          <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20 mb-4">
            Failed to load history data. Please try again.
          </div>
        ) : (
          <>
            <StockHistoryTable 
              movements={movements}
              isLoading={isLoading}
            />
            
            {!isLoading && movements.length > 0 && (
              <StockPagination 
                currentPage={currentPage}
                totalPages={totalPages}
                pageSize={pageSize}
                totalItems={totalItems}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
              />
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}
