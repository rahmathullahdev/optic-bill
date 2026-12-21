"use client";

import { useState, useEffect, useMemo } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { ProductListTable } from "@/components/products/ProductListTable";
import { ProductService, ApiProduct } from "@/services/product.service";
import { CategoryService, ApiCategory } from "@/services/category.service";
import { SettingsService } from "@/services/settings.service";
import { CustomField } from "@/types/custom-field";
import { useFetch } from "@/hooks/useApi";
import { useProductUrlState } from "@/hooks/useProductUrlState";
import { StockSummary } from "@/components/products/StockSummary";
import { calculateStockStatus } from "@/lib/stock";
import { exportToCSV } from "@/lib/export";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Upload, PackagePlus, Tags } from "lucide-react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { ProductSearchInput } from "@/components/products/ProductSearchInput";
import { ProductFilterDrawer } from "@/components/products/ProductFilterDrawer";
import { ProductSortDropdown, ProductSortOption } from "@/components/products/ProductSortDropdown";
import { AppliedProductFilters } from "@/components/products/AppliedProductFilters";
import { ProductBulkToolbar, ProductBulkActionType } from "@/components/products/ProductBulkToolbar";
import { BulkActionConfirmation } from "@/components/products/BulkActionConfirmation";
import { BulkStockModal } from "@/components/products/BulkStockModal";
import { BulkCategoryModal } from "@/components/products/BulkCategoryModal";
import { BulkGstModal } from "@/components/products/BulkGstModal";
import { ProductExportModal } from "@/components/products/ProductExportModal";
import { InventoryService } from "@/services/inventory.service";

export default function ProductsPage() {
  const { state, updateState, clearFilters } = useProductUrlState();
  
  // Search, filters, sort and paging all run on the server; the page holds one page of products.
  const productsUrl = useMemo(() => {
    const q = new URLSearchParams();
    if (state.search) q.set("search", state.search);
    if (state.categoryId !== "all") q.set("categoryId", state.categoryId);
    if (state.status !== "all") q.set("isActive", state.status === "active" ? "true" : "false");
    if (state.stockStatus !== "all") q.set("stockStatus", state.stockStatus);
    if (state.minPrice) q.set("minPrice", state.minPrice);
    if (state.maxPrice) q.set("maxPrice", state.maxPrice);
    if (state.minCost) q.set("minCost", state.minCost);
    if (state.maxCost) q.set("maxCost", state.maxCost);
    if (state.trayNo) q.set("trayNo", state.trayNo);
    if (state.trackInventory !== "all") q.set("trackInventory", state.trackInventory);
    if (state.negativeInventory !== "all") q.set("negativeInventory", state.negativeInventory);
    Object.keys(state).forEach((key) => {
      if (key.startsWith("custom_") && state[key] && state[key] !== "all") q.set(key, state[key]);
    });
    const sortMap: Record<string, string> = { newest: "createdAt-desc", oldest: "createdAt-asc" };
    q.set("sort", sortMap[state.sort] || state.sort);
    q.set("page", String(state.page));
    q.set("limit", String(state.size));
    return `/products?${q.toString()}`;
  }, [state]);
  const { data: response, isLoading, isFetching, error, refetch } = useFetch<{
    success: boolean;
    data: ApiProduct[];
    meta?: { total: number; stockCounts?: { total: number; healthy: number; lowStock: number; outOfStock: number } };
  }>(productsUrl, { instant: true });
  const { data: catResponse } = useFetch<{ success: boolean, data: ApiCategory[] }>("/categories");
  const [customFields, setCustomFields] = useState<CustomField[]>([]);

  useEffect(() => {
    SettingsService.getSettings()
      .then((res) => setCustomFields(res.customFieldDefinitions?.products || []))
      .catch(console.error);
  }, []);

  const products = response?.data || [];
  const categories = catResponse?.data || [];

  // Stock Update Modal State
  const [stockUpdateProduct, setStockUpdateProduct] = useState<ApiProduct | null>(null);
  const [newStockValue, setNewStockValue] = useState<string>("");
  const [isUpdatingStock, setIsUpdatingStock] = useState(false);

  // Bulk Operations State
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [bulkAction, setBulkAction] = useState<ProductBulkActionType | null>(null);
  const [isProcessingBulk, setIsProcessingBulk] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isBulkStockOpen, setIsBulkStockOpen] = useState(false);
  const [isBulkCategoryOpen, setIsBulkCategoryOpen] = useState(false);
  const [isBulkGstOpen, setIsBulkGstOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // Server-filtered page of products
  const filteredProducts = products;
  const totalProducts = response?.meta?.total ?? products.length;

  const stockCounts = response?.meta?.stockCounts ?? products.reduce((acc, product) => {
    const { status } = calculateStockStatus(product.stockQuantity ?? product.stock ?? (product as any).currentStock, product.minStockAlert);
    acc.total += 1;
    if (status === "IN_STOCK") acc.healthy += 1;
    if (status === "LOW_STOCK") acc.lowStock += 1;
    if (status === "OUT_OF_STOCK") acc.outOfStock += 1;
    return acc;
  }, { total: 0, healthy: 0, lowStock: 0, outOfStock: 0 });

  const handleDelete = async (id: string) => {
    try {
      await ProductService.deleteProduct(id);
      toast.success("Product deleted successfully");
      refetch();
    } catch (err) {
      toast.error("Failed to delete product");
      console.error(err);
    }
  };

  const getSelectedProductIds = () => {
    return Object.keys(rowSelection).filter(key => rowSelection[key]).map(String);
  };

  const handleBulkAction = (action: ProductBulkActionType) => {
    setBulkAction(action);
    if (action === "stock") {
      setIsBulkStockOpen(true);
    } else if (action === "category") {
      setIsBulkCategoryOpen(true);
    } else if (action === "gst") {
      setIsBulkGstOpen(true);
    } else if (action === "export") {
      setIsExportModalOpen(true);
    } else {
      setIsConfirmOpen(true);
    }
  };

  const handleBulkConfirm = async () => {
    const selectedIds = getSelectedProductIds();
    if (selectedIds.length === 0 || !bulkAction) return;

    setIsProcessingBulk(true);
    try {
      const promises = selectedIds.map(id => {
        if (bulkAction === "delete") {
          return ProductService.deleteProduct(id);
        } else if (bulkAction === "activate") {
          return ProductService.updateProduct(id, { isActive: true });
        } else if (bulkAction === "deactivate") {
          return ProductService.updateProduct(id, { isActive: false });
        } else if (bulkAction === "allow-negative") {
          return ProductService.updateProduct(id, { allowNegativeInventory: true });
        } else if (bulkAction === "disallow-negative") {
          return ProductService.updateProduct(id, { allowNegativeInventory: false });
        }
        return Promise.resolve();
      });

      const results = await Promise.allSettled(promises);
      const successCount = results.filter(r => r.status === "fulfilled").length;
      const failCount = results.filter(r => r.status === "rejected").length;

      if (failCount === 0) {
        toast.success(`Successfully processed ${successCount} products.`);
      } else {
        toast.warning(`Processed ${successCount} products. Failed on ${failCount}.`);
      }

      setRowSelection({});
      setIsConfirmOpen(false);
      refetch();
    } catch (error) {
      toast.error("An error occurred during bulk operation.");
    } finally {
      setIsProcessingBulk(false);
    }
  };

  const handleBulkStockConfirm = async (minStockAlert: number) => {
    const selectedIds = getSelectedProductIds();
    if (selectedIds.length === 0) return;

    setIsProcessingBulk(true);
    try {
      const promises = selectedIds.map(id => 
        ProductService.updateProduct(id, { minStockAlert })
      );

      const results = await Promise.allSettled(promises);
      const successCount = results.filter(r => r.status === "fulfilled").length;
      
      toast.success(`Successfully updated stock for ${successCount} products.`);
      setRowSelection({});
      setIsBulkStockOpen(false);
      refetch();
    } catch (error) {
      toast.error("Failed to update bulk stock.");
    } finally {
      setIsProcessingBulk(false);
    }
  };

  const handleBulkCategoryConfirm = async (categoryId: string) => {
    const selectedIds = getSelectedProductIds();
    if (selectedIds.length === 0) return;

    setIsProcessingBulk(true);
    try {
      const promises = selectedIds.map(id => 
        ProductService.updateProduct(id, { categoryId })
      );

      const results = await Promise.allSettled(promises);
      const successCount = results.filter(r => r.status === "fulfilled").length;
      
      toast.success(`Successfully assigned category to ${successCount} products.`);
      setRowSelection({});
      setIsBulkCategoryOpen(false);
      refetch();
    } catch (error) {
      toast.error("Failed to assign bulk category.");
    } finally {
      setIsProcessingBulk(false);
    }
  };

  const handleBulkGstConfirm = async (gstPercent: number) => {
    const selectedIds = getSelectedProductIds();
    if (selectedIds.length === 0) return;

    setIsProcessingBulk(true);
    const results = await Promise.allSettled(selectedIds.map(id => ProductService.updateProduct(id, { gstPercent })));
    const failed = selectedIds.filter((_, i) => results[i].status === "rejected");
    const done = selectedIds.length - failed.length;
    if (failed.length) toast.error(`GST changed on ${done} products. ${failed.length} could not be changed and are still selected; please try again.`);
    else toast.success(`GST is now ${gstPercent}% on ${done} product${done === 1 ? "" : "s"}.`);
    setRowSelection(Object.fromEntries(failed.map(id => [id, true])));
    setIsBulkGstOpen(false);
    setIsProcessingBulk(false);
    refetch();
  };

  const handleQuickStockUpdate = (product: ApiProduct) => {
    setStockUpdateProduct(product);
    const current = product.stockQuantity ?? product.stock ?? 0;
    setNewStockValue(current.toString());
  };

  const submitStockUpdate = async () => {
    if (!stockUpdateProduct) return;
    const stockNum = parseInt(newStockValue, 10);
    if (isNaN(stockNum) || stockNum < 0) {
      toast.error("Please enter a valid positive number.");
      return;
    }

    const currentStock = stockUpdateProduct.stockQuantity ?? stockUpdateProduct.stock ?? 0;
    const quantityDiff = stockNum - currentStock;

    if (quantityDiff === 0) {
      setStockUpdateProduct(null);
      return;
    }

    setIsUpdatingStock(true);
    try {
      await InventoryService.adjustStock({
        productId: stockUpdateProduct.id,
        adjustmentType: quantityDiff > 0 ? "IN" : "OUT",
        quantity: Math.abs(quantityDiff),
        notes: "Quick stock update from products list",
      });
      toast.success("Stock updated successfully!");
      setStockUpdateProduct(null);
      refetch();
    } catch (error) {
      toast.error("Failed to update stock");
    } finally {
      setIsUpdatingStock(false);
    }
  };



  return (
    <PageContainer title="Products" description="Manage your product inventory and catalog.">
      <ProductHeader 
        title="All Products" 
        action={{ label: "Add Product", href: "/products/create" }} 
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" asChild>
            <Link href="/categories">
              <Tags className="mr-2 h-4 w-4" />
              Categories
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
            <Download className="mr-2 h-4 w-4" /> Export
          </Button>
          <Button variant="outline" asChild>
            <Link href="/products/import">
              <Upload className="mr-2 h-4 w-4" />
              Import
            </Link>
          </Button>
        </div>
      </ProductHeader>
      
      {error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20">
          Failed to load products. Please try again.
        </div>
      ) : (
        <div className="space-y-6">
          <StockSummary 
            total={stockCounts.total}
            healthy={stockCounts.healthy}
            lowStock={stockCounts.lowStock}
            outOfStock={stockCounts.outOfStock}
            activeFilter={state.stockStatus === 'in-stock' ? 'IN_STOCK' : state.stockStatus === 'low-stock' ? 'LOW_STOCK' : state.stockStatus === 'out-of-stock' ? 'OUT_OF_STOCK' : 'all'}
            onFilterChange={(f) => updateState({ stockStatus: f === 'all' ? 'all' : f === 'IN_STOCK' ? 'in-stock' : f === 'LOW_STOCK' ? 'low-stock' : 'out-of-stock' })}
          />

          <div className="bg-card rounded-lg border border-border shadow-sm p-4">
            <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
              <div className="flex-1 w-full flex items-center gap-2">
                <ProductSearchInput 
                  initialValue={state.search} 
                  onSearch={(s) => updateState({ search: s })} 
                  isSearching={isLoading || isFetching}
                />
                <ProductFilterDrawer 
                  state={state} 
                  updateState={updateState} 
                  clearFilters={clearFilters}
                  categories={categories}
                  customFields={customFields}
                />
              </div>
              <ProductSortDropdown 
                value={state.sort as ProductSortOption} 
                onChange={(s) => updateState({ sort: s })} 
              />
            </div>
            
            <AppliedProductFilters 
              state={state} 
              updateState={updateState} 
              clearFilters={clearFilters} 
              categories={categories}
              customFields={customFields}
            />
          </div>

          <ProductListTable 
            data={filteredProducts} 
            categories={categories}
            isLoading={isLoading} 
            onDelete={handleDelete} 
            onQuickStockUpdate={handleQuickStockUpdate}
            rowSelection={rowSelection}
            onRowSelectionChange={setRowSelection}
            page={state.page}
            pageSize={state.size}
            totalItems={totalProducts}
            onPageChange={(page) => updateState({ page })}
            onPageSizeChange={(size) => updateState({ size, page: 0 })}
          />
        </div>
      )}

      {/* Bulk Operations UI */}
      <ProductBulkToolbar 
        selectedCount={Object.keys(rowSelection).filter(k => rowSelection[k]).length} 
        onClearSelection={() => setRowSelection({})} 
        onAction={handleBulkAction} 
      />

      <BulkActionConfirmation 
        isOpen={isConfirmOpen} 
        onClose={() => setIsConfirmOpen(false)} 
        onConfirm={handleBulkConfirm} 
        actionType={bulkAction} 
        selectedCount={Object.keys(rowSelection).filter(k => rowSelection[k]).length} 
        isProcessing={isProcessingBulk} 
      />

      <BulkStockModal 
        isOpen={isBulkStockOpen} 
        onClose={() => setIsBulkStockOpen(false)} 
        onConfirm={handleBulkStockConfirm} 
        selectedCount={Object.keys(rowSelection).filter(k => rowSelection[k]).length} 
        isProcessing={isProcessingBulk} 
      />

      <BulkCategoryModal 
        isOpen={isBulkCategoryOpen} 
        onClose={() => setIsBulkCategoryOpen(false)} 
        onConfirm={handleBulkCategoryConfirm} 
        selectedCount={Object.keys(rowSelection).filter(k => rowSelection[k]).length} 
        isProcessing={isProcessingBulk} 
        categories={categories}
      />

      <BulkGstModal
        key={String(isBulkGstOpen)}
        isOpen={isBulkGstOpen}
        onClose={() => setIsBulkGstOpen(false)}
        onConfirm={handleBulkGstConfirm}
        selectedCount={getSelectedProductIds().length}
        isProcessing={isProcessingBulk}
      />

      {/* Quick Stock Update Modal */}
      <Dialog open={!!stockUpdateProduct} onOpenChange={(open) => !open && setStockUpdateProduct(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-primary" />
              Quick Stock Update
            </DialogTitle>
            <DialogDescription>
              Update inventory level for <strong className="text-foreground">{stockUpdateProduct?.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="space-y-2">
              <label htmlFor="stockValue" className="text-sm font-medium">New Stock Quantity</label>
              <Input 
                id="stockValue"
                type="number"
                min="0"
                value={newStockValue}
                onChange={(e) => setNewStockValue(e.target.value)}
                autoFocus
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStockUpdateProduct(null)} disabled={isUpdatingStock}>
              Cancel
            </Button>
            <Button onClick={submitStockUpdate} disabled={isUpdatingStock}>
              {isUpdatingStock ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProductExportModal 
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        products={filteredProducts}
        selectedIds={Object.keys(rowSelection).filter(k => rowSelection[k])}
        totalCount={totalProducts}
      />
    </PageContainer>
  );
}

