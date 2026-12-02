"use client";

import { useEffect, useState } from "react";
import { Product } from "@/types/product";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Plus } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ProductService } from "@/services/product.service";

interface ProductSelectorProps { onSelect: (product: Product) => void; }

export function ProductSelector({ onSelect }: ProductSelectorProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!searchTerm.trim()) {
      const clearTimer = setTimeout(() => { if (!cancelled) setProducts([]); }, 0);
      return () => { cancelled = true; clearTimeout(clearTimer); };
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const rows = await ProductService.getProducts({ search: searchTerm.trim() });
        if (!cancelled) setProducts(rows.slice(0, 8).map((p) => ({
          id: String(p.id), name: p.name, sku: p.sku || "", barcode: p.barcode,
          categoryId: String(p.categoryId || ""), costPrice: Number(p.costPrice) || 0,
          sellingPrice: Number(p.sellingPrice) || 0, gstPercent: Number(p.gstPercent) || 0,
          minStockAlert: Number(p.minStockAlert) || 0, currentStock: Number(p.stockQuantity ?? p.stock ?? 0),
          isActive: p.isActive !== false,
          stockStatus: Number(p.stockQuantity ?? p.stock ?? 0) <= 0 ? "OUT_OF_STOCK" : Number(p.stockQuantity ?? p.stock ?? 0) <= Number(p.minStockAlert || 0) ? "LOW_STOCK" : "IN_STOCK",
        })));
      } finally { if (!cancelled) setLoading(false); }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [searchTerm]);

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search products by name or SKU..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9 h-11 text-base bg-background focus-visible:ring-primary shadow-sm" />
      </div>
      {searchTerm && (
        <div className="rounded-md border border-border bg-card overflow-hidden">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow><TableHead>Product</TableHead><TableHead>Price</TableHead><TableHead>Stock</TableHead><TableHead></TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {products.map(product => (
                <TableRow key={product.id} className="h-12">
                  <TableCell className="py-2"><div className="font-medium text-sm leading-tight">{product.name}</div><div className="text-xs text-muted-foreground">{product.sku}</div></TableCell>
                  <TableCell className="py-2">₹{(product.sellingPrice / 100).toFixed(2)}</TableCell>
                  <TableCell className="py-2"><span className={product.currentStock > 0 ? "text-green-600 font-medium" : "text-destructive font-medium"}>{product.currentStock}</span></TableCell>
                  <TableCell className="text-right py-2">
                    <Button variant="secondary" size="sm" disabled={!product.isActive} onClick={() => { onSelect(product); setSearchTerm(""); }}>
                      <Plus className="h-4 w-4 mr-1" />Add
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!loading && products.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground py-4">No products found.</TableCell></TableRow>}
              {loading && <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground py-4">Searching...</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
