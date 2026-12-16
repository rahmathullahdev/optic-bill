"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PowerStockDialog } from "@/components/inventory/PowerStockDialog";
import { Button } from "@/components/ui/button";
import { fetchClient } from "@/lib/api-client";
import { hasPowerStock } from "@/lib/inventory/powers";
import type { ApiProduct } from "@/services/product.service";

/** Extra ways to count a product: lenses by power, or a barcode for each piece. */
export function ProductStockTools({ product, onChanged }: { product: ApiProduct; onChanged: () => void }) {
  const [powers, setPowers] = useState(false);
  const [busy, setBusy] = useState(false);
  const lens = ["LENS", "CONTACT_LENS"].includes(String(product.productType || "").toUpperCase());
  if (product.trackInventory === false) return null;

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    try { toast.success(await work()); onChanged(); } catch (e: any) { toast.error(e?.message || "Could not change this product"); }
    setBusy(false);
  };
  const start = () => run(async () => {
    const res = await fetchClient<{ data: { created: number } }>("/inventory/units", { method: "POST", data: { productId: product.id } });
    return `${res.data.created} pieces now have their own barcode. Print the labels next.`;
  });
  const stop = () => {
    if (!window.confirm("Go back to one barcode for the product? Pieces already numbered keep their history, but new stock will not get piece barcodes.")) return;
    void run(async () => { await fetchClient(`/products/${encodeURIComponent(product.id)}`, { method: "PUT", data: { unitBarcodes: false } }); return "This product now uses one barcode"; });
  };

  return (
    <div className="flex flex-wrap gap-2 border-t pt-3">
      {(lens || hasPowerStock(product)) && !product.unitBarcodes && <Button size="sm" variant="outline" id="product-powers" onClick={() => setPowers(true)}>Stock by power</Button>}
      {product.unitBarcodes ? <>
        <Button size="sm" variant="outline" asChild><Link href={`/purchases/barcodes/pieces?productId=${encodeURIComponent(product.id)}`}>See pieces</Link></Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={stop}>Use one barcode</Button>
      </> : !hasPowerStock(product) && <Button size="sm" variant="outline" id="product-pieces" disabled={busy} onClick={start}>Barcode for each piece</Button>}
      {powers && <PowerStockDialog product={product} onClose={() => setPowers(false)} onSaved={onChanged} />}
    </div>
  );
}
