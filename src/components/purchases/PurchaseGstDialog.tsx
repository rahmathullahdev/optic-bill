"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface GstDifference { productId: string; name: string; billGst: number; productGst: number }

/** Asked while saving a purchase whose GST % is not the one on the product; the product changes only on "Yes". */
export function PurchaseGstDialog({ lines, onAnswer, onClose }: { lines: GstDifference[]; onAnswer: (update: boolean) => void; onClose: () => void }) {
  const one = lines.length === 1;
  return (
    <Dialog open={lines.length > 0} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{one ? "Change this product's GST?" : "Change the GST of these products?"}</DialogTitle>
          <DialogDescription>The GST on this bill is not the same as on the product. If you say yes, your next sales use the bill&apos;s rate. The purchase is saved either way.</DialogDescription>
        </DialogHeader>
        <ul className="max-h-64 divide-y overflow-y-auto rounded-md border text-sm" data-testid="purchase-gst-lines">
          {lines.map((l) => (
            <li key={l.productId} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0 truncate font-medium">{l.name}</span>
              <span className="shrink-0 text-muted-foreground">Bill <b className="text-foreground">{l.billGst}%</b>, product <b className="text-foreground">{l.productGst}%</b></span>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" id="purchase-gst-keep" onClick={() => onAnswer(false)}>{one ? `No, keep ${lines[0].productGst}%` : "No, keep product GST"}</Button>
          <Button id="purchase-gst-update" onClick={() => onAnswer(true)}>{one ? `Yes, change to ${lines[0].billGst}%` : `Yes, change ${lines.length} products`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
