import { useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiProduct } from "@/services/product.service";
import { ApiCategory } from "@/services/category.service";
import { StockStatusBadge, StockStatus } from "@/components/products/StockStatusBadge";
import { calculateStockStatus } from "@/lib/stock";
import { Checkbox } from "@/components/ui/checkbox";
import { StockActionsDropdown } from "./StockActionsDropdown";
import { EmptyStockState } from "./EmptyStockState";
import { useRouter } from "next/navigation";
import { handleRowClick } from "@/lib/table-utils";
import { inTransit, stockAt } from "@/lib/inventory/places";
import type { ApiLocation } from "@/types/location";

interface StockTableProps {
  products: ApiProduct[];
  categories: ApiCategory[];
  isLoading: boolean;
  searchQuery?: string;
  onAdjustStock: (product: ApiProduct) => void;
  selectedIds?: Set<string>;
  onSelectAll?: (checked: boolean) => void;
  onSelectRow?: (id: string, checked: boolean) => void;
  /** With two or more, each branch's share shows under the total. */
  branches?: ApiLocation[];
}

const placeOf = (b: ApiLocation) => ({ id: String(b.id), stockKey: b.stockKey ?? null });

export function StockTable({
  products,
  categories,
  isLoading,
  searchQuery,
  onAdjustStock,
  selectedIds = new Set(),
  onSelectAll,
  onSelectRow,
  branches = []
}: StockTableProps) {
  const router = useRouter();
  
  const isAllSelected = products.length > 0 && products.every(p => selectedIds.has(p.id));
  const isSomeSelected = products.some(p => selectedIds.has(p.id)) && !isAllSelected;

  
  if (isLoading) {
    return (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12 px-4"></TableHead>
              <TableHead>Product Info</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Current Stock</TableHead>
              <TableHead className="text-right">Available</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last Updated</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[1, 2, 3, 4, 5].map((i) => (
              <TableRow key={i}>
                <TableCell className="px-4"><div className="h-4 w-4 bg-muted rounded animate-pulse" /></TableCell>
                <TableCell><div className="h-4 bg-muted rounded animate-pulse w-3/4 mb-2" /><div className="h-3 bg-muted rounded animate-pulse w-1/2" /></TableCell>
                <TableCell><div className="h-4 bg-muted rounded animate-pulse w-24" /></TableCell>
                <TableCell className="text-right"><div className="h-4 bg-muted rounded animate-pulse w-12 ml-auto" /></TableCell>
                <TableCell className="text-right"><div className="h-4 bg-muted rounded animate-pulse w-12 ml-auto" /></TableCell>
                <TableCell><div className="h-6 bg-muted rounded-full animate-pulse w-20" /></TableCell>
                <TableCell><div className="h-4 bg-muted rounded animate-pulse w-24" /></TableCell>
                <TableCell className="text-right"><div className="h-8 bg-muted rounded animate-pulse w-8 ml-auto" /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="rounded-md border bg-card">
        <EmptyStockState searchQuery={searchQuery} hasFilters={false} />
      </div>
    );
  }

  return (
    <div className="rounded-md border bg-card overflow-hidden">
      <Table className="responsive-table">
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead className="w-12 px-4">
              {onSelectAll && (
                <Checkbox 
                  checked={isAllSelected}
                  onCheckedChange={(checked) => onSelectAll(checked === true)}
                  aria-label="Select all"
                />
              )}
            </TableHead>
            <TableHead className="w-[300px]">Product Info</TableHead>
            <TableHead>Category</TableHead>
            <TableHead className="text-right">Current Stock</TableHead>
            <TableHead className="text-right text-muted-foreground">Reserved</TableHead>
            <TableHead className="text-right font-medium">Available</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Last Updated</TableHead>
            <TableHead className="text-right pr-4">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((product) => {
            const currentStock = Number((product as any).stockQuantity ?? (product as any).stock ?? 0);
            const reservedStock = 0; // Simulated for now since API doesn't provide it
            const availableStock = currentStock - reservedStock;
            
            const { status } = calculateStockStatus(currentStock, product.minStockAlert);
            const category = categories.find(c => c.id === product.categoryId);
            
            let dateStr = "Unknown";
            const dateObj = new Date(product.updatedAt || product.createdAt || 0);
            if (!isNaN(dateObj.getTime())) {
              dateStr = dateObj.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
            }

            return (
              <TableRow 
                key={product.id} 
                className="hover:bg-muted/50 cursor-pointer transition-colors"
                tabIndex={0}
                onClick={(e) => handleRowClick(e, router, `/products/${product.id}`)}
                onKeyDown={(e) => handleRowClick(e, router, `/products/${product.id}`)}
              >
                <TableCell className="px-4" data-label="Select">
                  {onSelectRow && (
                    <Checkbox 
                      checked={selectedIds.has(product.id)}
                      onCheckedChange={(checked) => onSelectRow(product.id, checked === true)}
                      aria-label={`Select ${product.name}`}
                    />
                  )}
                </TableCell>
                <TableCell data-label="Product">
                  <div className="flex flex-col">
                    <span className="font-medium text-foreground">{product.name}</span>
                    <span className="text-xs text-muted-foreground">{product.sku}</span>
                  </div>
                </TableCell>
                <TableCell data-label="Category">
                  {category ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-secondary text-secondary-foreground">
                      {category.name}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">Uncategorized</span>
                  )}
                </TableCell>
                <TableCell className="text-right font-medium" data-label="Current Stock">
                  {currentStock}
                  {branches.length > 1 && <div className="text-xs font-normal text-muted-foreground whitespace-nowrap" data-testid="branch-stock">
                    {branches.map((b) => <div key={b.id}>{b.name}: {stockAt(product, { branch: placeOf(b), all: branches.map(placeOf) })}</div>)}
                    {inTransit(product) > 0 && <div>In transit: {inTransit(product)}</div>}
                  </div>}
                </TableCell>
                <TableCell className="text-right text-muted-foreground text-sm" data-label="Reserved">
                  {reservedStock}
                </TableCell>
                <TableCell className="text-right font-bold text-primary" data-label="Available">
                  {availableStock}
                </TableCell>
                <TableCell data-label="Status">
                  <StockStatusBadge status={status as StockStatus} />
                </TableCell>
                <TableCell className="text-sm text-muted-foreground" data-label="Last Updated">
                  {dateStr}
                </TableCell>
                <TableCell className="text-right pr-4" data-label="Actions">
                  <StockActionsDropdown 
                    product={product} 
                    onAdjustStock={onAdjustStock}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}


