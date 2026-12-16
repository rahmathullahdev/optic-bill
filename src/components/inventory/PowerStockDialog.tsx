"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PowerGrid } from "@/components/inventory/PowerGrid";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { fetchClient } from "@/lib/api-client";
import { stockOf } from "@/lib/inventory/places";
import { hasPowerStock, powerTotal, type PowerQty } from "@/lib/inventory/powers";
import type { ApiProduct } from "@/services/product.service";

/** Enters how many lenses there are of each power, for opening stock and recounts. */
export function PowerStockDialog({ product, onClose, onSaved }: { product: ApiProduct; onClose: () => void; onSaved: () => void }) {
  const [powers, setPowers] = useState<PowerQty>(() => ({ ...(product.powerStock || {}) }));
  const [withAdd, setWithAdd] = useState(product.powerStockAdd === true);
  const [busy, setBusy] = useState(false);
  const tracked = hasPowerStock(product);
  const now = stockOf(product);
  const total = powerTotal(powers);

  const save = async (stop = false) => {
    if (stop && !window.confirm(`Stop tracking ${product.name} by power? The total stock stays ${now}, but the count of each power is removed.`)) return;
    setBusy(true);
    try {
      await fetchClient("/inventory/powers", { method: "PUT", data: stop ? { productId: product.id, stop: true } : { productId: product.id, powers, withAdd } });
      toast.success(stop ? "Stock is now one total again" : "Stock by power saved");
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e?.message || "Could not save the powers");
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Stock by power</DialogTitle>
          <DialogDescription>{product.name}. Enter the number of lenses of each power. Bills then take lenses from the power sold.</DialogDescription>
        </DialogHeader>
        <label className="flex items-center gap-3 text-sm"><Switch checked={withAdd} disabled={tracked} onCheckedChange={setWithAdd} />This lens has an addition (bifocal or progressive)</label>
        <PowerGrid key={String(withAdd)} value={powers} onChange={setPowers} withAdd={withAdd} />
        <p className="text-sm text-muted-foreground">{total === now ? `Total stock stays ${now}.` : `Total stock changes from ${now} to ${total}.`}</p>
        <DialogFooter>
          {tracked && <Button variant="ghost" className="sm:mr-auto" disabled={busy} onClick={() => save(true)}>Stop tracking by power</Button>}
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button id="power-stock-save" onClick={() => save()} disabled={busy || !Object.keys(powers).length}>Save stock</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
