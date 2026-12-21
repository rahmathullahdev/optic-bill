import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecordLink } from "@/components/shared/RecordLink";

export function LowStockCard({ alert }: { alert: any }) {
  const product = alert?.product || alert;
  if (!product) return null;
  const id = product.id || alert.productId;
  const stock = Number(alert.currentStock ?? product.stockQuantity ?? product.stock ?? 0);
  const min = Number(alert.minimumStock ?? product.minStockAlert ?? 0);
  return (
    <div className="bg-card rounded-lg border border-red-200 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-full bg-red-100 flex items-center justify-center shrink-0"><AlertTriangle className="h-5 w-5 text-red-600" /></div>
        <div>
          <h4 className="font-medium text-foreground">{product.name || 'Product'}</h4>
          <p className="text-sm text-muted-foreground">SKU: {product.sku || '-'}</p>
          <div className="flex items-center gap-2 mt-2 text-sm">
            <span className="font-bold text-red-600">{stock} in stock</span>
            <span className="text-muted-foreground">(Min: {min})</span>
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild><RecordLink href={`/products/${id}`}>View</RecordLink></Button>
      </div>
    </div>
  );
}
