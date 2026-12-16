"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProductPriceFixList } from "@/components/purchases/ProductPriceFixList";
import { OrderService } from "@/services/order.service";
import { ProductService, type ApiProduct } from "@/services/product.service";
import type { ApiInvoice } from "@/types/order";

/** Purchase prices of the items on an order, editable in place (used for stock value and loss reports). */
export function OrderCostDialog({ invoice, onClose }: { invoice: ApiInvoice | null; onClose: () => void }) {
  const [loaded, setLoaded] = useState<{ id: string; products: ApiProduct[] } | null>(null);
  const [tick, setTick] = useState(0);
  const invoiceId = invoice?.id;

  useEffect(() => {
    if (!invoiceId) return;
    let alive = true;
    OrderService.getOrderById(invoiceId)
      .then((full) => Promise.all(Array.from(new Set((full.lines || []).map((l) => l.productId))).map((id) => ProductService.getProductById(id).catch(() => null))))
      .then((list) => { if (alive) setLoaded({ id: invoiceId, products: list.filter((p): p is ApiProduct => !!p) }); })
      .catch(() => { if (alive) setLoaded({ id: invoiceId, products: [] }); });
    return () => { alive = false; };
  }, [invoiceId, tick]);

  return (
    <Dialog open={!!invoice} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Purchase prices: {invoice?.invoiceNumber}</DialogTitle>
          <DialogDescription>Saved on the product and used for stock value and loss reports. The customer&apos;s bill does not change.</DialogDescription>
        </DialogHeader>
        {loaded?.id !== invoiceId ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Loading items…</p>
        ) : (
          <ProductPriceFixList
            products={loaded?.products || []}
            field="costPrice"
            idPrefix="order-cost"
            intro="The grey figure is the current price. Type a new one and press Enter."
            emptyText="The products on this order could not be found."
            onFixed={() => setTick((t) => t + 1)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
