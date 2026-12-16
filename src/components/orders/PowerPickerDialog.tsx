"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parsePowerKey, powerLabel, powerTotal, type PowerQty } from "@/lib/inventory/powers";
import type { ApiProduct } from "@/services/product.service";

const typed = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));

/** Chooses which powers of a lens to sell, from those in stock. */
export function PowerPickerDialog({ product, value, onClose, onPick }: { product: ApiProduct; value?: PowerQty; onClose: () => void; onPick: (powers: PowerQty) => void }) {
  const [chosen, setChosen] = useState<PowerQty>(value || {});
  const [sph, setSph] = useState("");
  const [cyl, setCyl] = useState("");
  const stock = product.powerStock || {};
  const s = typed(sph), c = typed(cyl);
  const keys = Object.keys(stock)
    .filter((k) => (stock[k] > 0 || product.allowNegativeInventory || chosen[k]))
    .map((k) => ({ k, p: parsePowerKey(k) }))
    .filter(({ p }) => (s === null || p.sph === s) && (c === null || p.cyl === c))
    .sort((a, b) => a.p.sph - b.p.sph || b.p.cyl - a.p.cyl || (a.p.add || 0) - (b.p.add || 0));
  const total = powerTotal(chosen);
  const set = (k: string, raw: string) => setChosen((all) => {
    const max = product.allowNegativeInventory ? 9999 : stock[k];
    const n = Math.max(0, Math.min(max, parseInt(raw, 10) || 0));
    const next = { ...all, [k]: n };
    if (!n) delete next[k];
    return next;
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Choose the power</DialogTitle><DialogDescription>{product.name}. Only powers in stock are listed, in minus-cylinder form.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><Label htmlFor="pick-sph">SPH</Label><Input id="pick-sph" inputMode="text" placeholder="e.g. -2.00" value={sph} onChange={(e) => setSph(e.target.value)} autoFocus /></div>
          <div className="space-y-1"><Label htmlFor="pick-cyl">CYL</Label><Input id="pick-cyl" inputMode="text" placeholder="e.g. -0.50" value={cyl} onChange={(e) => setCyl(e.target.value)} /></div>
        </div>
        <div className="max-h-72 divide-y overflow-y-auto rounded-md border">
          {keys.length === 0 ? <p className="p-4 text-center text-sm text-muted-foreground">{s !== null || c !== null ? "This power is not in stock." : "No power of this lens is in stock."}</p> : keys.map(({ k }) => (
            <div key={k} className="flex items-center gap-3 px-3 py-2" data-testid="power-option">
              <span className="flex-1 font-mono">{powerLabel(k)}</span>
              <span className="text-xs text-muted-foreground">{stock[k]} in stock</span>
              <Input inputMode="numeric" aria-label={`Quantity of ${powerLabel(k)}`} className="h-8 w-16 text-center" placeholder="0" value={chosen[k] || ""} onChange={(e) => set(k, e.target.value)} />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button id="power-pick-save" disabled={!total} onClick={() => { onPick(chosen); onClose(); }}>Use {total} {total === 1 ? "lens" : "lenses"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
