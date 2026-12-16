import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Package, PlusCircle, PackagePlus } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { QuickAddProductDialog } from "@/components/products/QuickAddProductDialog";
import { ProductService, ApiProduct } from "@/services/product.service";
import { useBranches } from "@/hooks/useBranches";
import { ShortcutService, Shortcut } from "@/services/shortcut.service";
import { tracksInventory, allowsNegativeStock } from "@/lib/products/product-type";

interface ProductOrderSelectorProps {
  onAdd: (product: ApiProduct) => void;
  disabled?: boolean;
  /** Hide the "Add new item" entry (e.g. for cashiers who may not create products). */
  allowQuickAdd?: boolean;
}

function productStock(product: ApiProduct): number {
  return Number(product.stock ?? product.stockQuantity ?? 0);
}

/** Can this product be put on an invoice right now? */
export function isSellable(product: ApiProduct, stock = productStock(product)): { ok: boolean; reason?: string } {
  if (!product.isActive) return { ok: false, reason: `"${product.name}" is inactive and cannot be added.` };
  if (tracksInventory(product as any) && !allowsNegativeStock(product as any) && stock <= 0) return { ok: false, reason: `"${product.name}" is out of stock.` };
  return { ok: true };
}

export function ProductOrderSelector({ onAdd, disabled, allowQuickAdd = true }: ProductOrderSelectorProps) {
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [created, setCreated] = useState<ApiProduct[]>([]);
  const { stockHere } = useBranches();

  useEffect(() => {
    ShortcutService.getAllShortcuts().then(setShortcuts).catch(console.error);
  }, []);

  const load = async (search: string) => {
    const data = await ProductService.getProducts({ search, limit: 40 });
    return data.filter((p) => p.isActive);
  };

  const handleKeyDown = async (
    e: React.KeyboardEvent<HTMLInputElement>,
    ctx: { search: string; items: ApiProduct[]; select: (p: ApiProduct) => void }
  ) => {
    if (e.key !== "Enter") return;
    const term = ctx.search.trim();
    if (!term) return;

    const termUpper = term.toUpperCase();
    const shortcutMatch = shortcuts.find((s) => s.shortcutKey === termUpper);
    if (shortcutMatch) {
      e.preventDefault();
      try {
        const product = await ProductService.getProductById(shortcutMatch.productId);
        const check = isSellable(product, stockHere(product));
        if (check.ok) {
          ctx.select(product);
          toast.success(`Added ${product.name} via shortcut '${termUpper}'`);
        } else {
          toast.error("Shortcut product is out of stock or inactive.");
        }
      } catch {
        toast.error("Failed to load shortcut product");
      }
      return;
    }

    // Exact barcode or SKU match in the loaded list (unified command line)
    const exact = ctx.items.find(
      (p) => p.matchedUnit === term || p.barcode?.toLowerCase() === term.toLowerCase() || p.sku?.toLowerCase() === term.toLowerCase()
    );
    if (exact) {
      e.preventDefault();
      const check = isSellable(exact, stockHere(exact));
      if (!check.ok) toast.error(check.reason);
      else {
        ctx.select(exact);
        toast.success(`Added ${exact.name}`);
      }
    }
  };

  return (
    <>
      <SearchPicker<ApiProduct>
        id="pos-product-search-btn"
        placeholder="Search and add product to invoice..."
        icon={<Package className="h-4 w-4 shrink-0" />}
        searchPlaceholder="Search by name, SKU, barcode, or Shortcut Key..."
        emptyText="No active products found."
        disabled={disabled}
        load={load}
        extraItems={created}
        getKey={(p) => p.id}
        isItemDisabled={(p) => !isSellable(p, stockHere(p)).ok}
        onSelect={onAdd}
        onInputKeyDown={handleKeyDown}
        contentClassName="w-[300px] sm:w-[520px]"
        renderItem={(product) => {
          const stock = stockHere(product);
          const tracked = tracksInventory(product as any);
          const isOutOfStock = tracked && stock <= 0;
          const isLowStock = tracked && stock > 0 && stock <= (product.minStockAlert || 5);
          return (
            <>
              <div className="flex flex-col flex-1 gap-1 py-1">
                <div className="flex justify-between items-start">
                  <span className="font-medium text-foreground">{product.name}</span>
                  <span className="font-bold text-primary">{formatCurrency(product.sellingPrice)}</span>
                </div>
                <div className="flex flex-wrap justify-between items-center text-xs gap-2 mt-1">
                  <span className="text-muted-foreground">SKU: {product.sku}</span>
                  <div className="flex gap-2">
                    {!tracked ? (
                      <Badge variant="outline" className="text-[10px] h-4 py-0 px-1">Made to order</Badge>
                    ) : isOutOfStock ? (
                      <Badge variant="destructive" className="text-[10px] h-4 py-0 px-1">Out of Stock</Badge>
                    ) : isLowStock ? (
                      <Badge variant="secondary" className="text-[10px] h-4 py-0 px-1 text-orange-600 bg-orange-100 border-orange-200">Low Stock: {stock}</Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] h-4 py-0 px-1 text-emerald-600 bg-emerald-50 border-emerald-200">In Stock: {stock}</Badge>
                    )}
                    {product.gstPercent > 0 && (
                      <Badge variant="outline" className="text-[10px] h-4 py-0 px-1">+{product.gstPercent}% Tax</Badge>
                    )}
                  </div>
                </div>
              </div>
              {!isOutOfStock && <PlusCircle className="ml-3 h-5 w-5 text-muted-foreground opacity-50 shrink-0" />}
            </>
          );
        }}
        footer={
          allowQuickAdd
            ? (close) => (
                <Button
                  type="button"
                  variant="outline"
                  id="pos-product-quick-add"
                  className="w-full justify-start text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                  onClick={() => {
                    close();
                    setQuickAddOpen(true);
                  }}
                >
                  <PackagePlus className="mr-2 h-4 w-4" />
                  Add new item (not in product list)
                </Button>
              )
            : undefined
        }
      />

      <QuickAddProductDialog
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        context="sale"
        onCreated={(product) => {
          setCreated((prev) => [product, ...prev]);
          onAdd(product);
        }}
      />
    </>
  );
}
