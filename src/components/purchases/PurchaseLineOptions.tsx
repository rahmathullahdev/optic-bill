"use client";

import { useState } from "react";
import { Grid3X3 } from "lucide-react";
import { PowerGrid } from "@/components/inventory/PowerGrid";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { hasPowerStock, powerTotal, type PowerQty } from "@/lib/inventory/powers";
import { BARCODE_OPTIONS, type BarcodeOption } from "@/lib/purchases/totals";
import type { ApiProduct } from "@/services/product.service";

export interface PurchaseLineExtras {
  hsnCode: string;
  barcodeOption: BarcodeOption;
  /** Bought by the box: pieces in each. 1 means bought by the piece. */
  unitFactor: number;
  powers?: PowerQty;
}

export const lineExtras = (product: ApiProduct, saved: Partial<PurchaseLineExtras> = {}): PurchaseLineExtras => ({
  hsnCode: saved.hsnCode ?? product.hsnCode ?? "",
  barcodeOption: saved.barcodeOption ?? (product.unitBarcodes ? "SYSTEM" : product.barcodeNotRequired ? "NONE" : "COMMON"),
  unitFactor: saved.unitFactor || 1,
  powers: saved.powers,
});

/** Second row of a purchase line: HSN, how the goods are labelled, box or piece, and lens powers. */
export function PurchaseLineOptions({ product, quantity, extras, onChange }: { product: ApiProduct; quantity: number; extras: PurchaseLineExtras; onChange: (patch: Partial<PurchaseLineExtras> & { quantity?: number }) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PowerQty>({});
  const lens = ["LENS", "CONTACT_LENS"].includes(String(product.productType || "").toUpperCase()) || hasPowerStock(product);
  const boxSize = Number(product.piecesPerBox) || 0;
  const pieces = quantity * extras.unitFactor;
  const byPower = !!extras.powers;
  const total = powerTotal(draft);
  const option = BARCODE_OPTIONS.find((o) => o.value === extras.barcodeOption)!;

  const use = () => {
    const powers = Object.fromEntries(Object.entries(draft).filter(([, q]) => q > 0));
    onChange(total ? { powers, quantity: total / extras.unitFactor } : { powers: undefined });
    setOpen(false);
  };

  return (
    <div className="col-span-2 flex flex-wrap items-center gap-2 border-t pt-2 text-xs lg:col-span-12">
      <label className="flex items-center gap-1.5 text-muted-foreground">HSN<Input aria-label="HSN code" className="h-8 w-24" maxLength={20} value={extras.hsnCode} onChange={(e) => onChange({ hsnCode: e.target.value })} /></label>
      <Select value={extras.barcodeOption} onValueChange={(v) => v && onChange({ barcodeOption: v as BarcodeOption })}>
        <SelectTrigger aria-label="Barcode option" className="h-8 w-52 text-xs"><SelectValue>{option.label}</SelectValue></SelectTrigger>
        <SelectContent>{BARCODE_OPTIONS.filter((o) => !(byPower || hasPowerStock(product)) || o.value !== "SYSTEM").map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
      {boxSize > 1 && (
        <Select value={String(extras.unitFactor)} onValueChange={(v) => v && onChange({ unitFactor: Number(v), powers: undefined })}>
          <SelectTrigger aria-label="Bought by" className="h-8 w-40 text-xs"><SelectValue>{extras.unitFactor > 1 ? `Box of ${extras.unitFactor}` : "By the piece"}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="1">By the piece</SelectItem><SelectItem value={String(boxSize)}>Box of {boxSize}</SelectItem></SelectContent>
        </Select>
      )}
      {lens && !product.unitBarcodes && extras.barcodeOption !== "SYSTEM" && (
        <Button type="button" size="sm" variant={byPower ? "secondary" : "outline"} className="h-8 text-xs" data-testid="purchase-powers" onClick={() => { setDraft(extras.powers || {}); setOpen(true); }}>
          <Grid3X3 className="mr-1.5 h-3.5 w-3.5" />{byPower ? `${Object.keys(extras.powers!).length} powers` : "Enter by power"}
        </Button>
      )}
      {extras.unitFactor > 1 && <span className="text-muted-foreground">{pieces} pieces go into stock. Prices are per box.</span>}
      {hasPowerStock(product) && !byPower && <span className="text-amber-700 dark:text-amber-400">This lens is stocked by power. Enter the powers so they can be sold.</span>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-5xl">
          <DialogHeader><DialogTitle>Quantity by power</DialogTitle><DialogDescription>{product.name}. Enter the number of {extras.unitFactor > 1 ? "pieces" : "lenses"} received of each power.</DialogDescription></DialogHeader>
          <PowerGrid value={draft} onChange={setDraft} withAdd={product.powerStockAdd === true} />
          {total % extras.unitFactor !== 0 && <p className="text-sm text-destructive">A box has {extras.unitFactor} pieces, so the total must be a multiple of {extras.unitFactor}.</p>}
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button id="purchase-powers-save" disabled={total % extras.unitFactor !== 0} onClick={use}>{total ? `Use ${total}` : "Clear powers"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
