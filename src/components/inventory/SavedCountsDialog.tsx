"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchClient } from "@/lib/api-client";
import { exportToXLSX } from "@/lib/export";
import { AUDIT_REASONS, type StockAudit } from "@/lib/inventory/stock-audit";
import type { ApiProduct } from "@/services/product.service";

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const pathOf = (a: StockAudit) => `/inventory/audits/${encodeURIComponent(a.id)}`;

interface SavedCountsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  audits: StockAudit[];
  products: ApiProduct[];
  onContinue: (audit: StockAudit) => void;
  onChanged: () => void;
}

/** Stock counts saved to carry on later, and the ones already posted. */
export function SavedCountsDialog({ open, onOpenChange, audits, products, onContinue, onChanged }: SavedCountsDialogProps) {
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (e) { toast.error(e instanceof Error ? e.message : "That did not work"); } finally { setBusy(false); }
  };
  const load = async (a: StockAudit) => (await fetchClient<{ data: StockAudit }>(pathOf(a))).data;

  const download = (a: StockAudit) => run(async () => {
    const { lines = [] } = await load(a);
    const byId = new Map(products.map((p) => [String(p.id), p]));
    exportToXLSX(
      lines.map((l) => ({ product: byId.get(l.productId)?.name || l.productId, sku: byId.get(l.productId)?.sku || "", system: l.system, counted: l.counted, diff: l.counted - l.system, reason: l.counted < l.system ? AUDIT_REASONS.find((r) => r.value === l.reason)?.label || "" : "", notes: l.notes })),
      [{ header: "Product", key: "product" }, { header: "SKU", key: "sku" }, { header: "System", key: "system" }, { header: "Counted", key: "counted" }, { header: "Difference", key: "diff" }, { header: "Reason", key: "reason" }, { header: "Notes", key: "notes" }],
      `stock-count-${a.auditNumber}`,
    );
  });

  const remove = (a: StockAudit) => {
    if (!window.confirm(`Throw away the saved count ${a.auditNumber}? Stock is not changed.`)) return;
    void run(async () => { await fetchClient(pathOf(a), { method: "DELETE" }); toast.success(`${a.auditNumber} deleted`); onChanged(); });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Stock counts</DialogTitle>
          <DialogDescription>Carry on with a saved count, or look back at the ones already posted.</DialogDescription>
        </DialogHeader>
        {audits.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No counts yet. Enter what you counted and press Save count.</p>
        ) : (
          <div className="divide-y divide-border rounded-lg border">
            {audits.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm" data-testid="saved-count">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium">{a.auditNumber} <Badge variant={a.status === "DRAFT" ? "secondary" : "outline"}>{a.status === "DRAFT" ? "Saved" : "Posted"}</Badge></div>
                  <div className="text-xs text-muted-foreground">
                    {a.counted} product{a.counted === 1 ? "" : "s"} counted · short {a.shortage} · excess {a.excess} · {a.status === "DRAFT" ? `saved ${when(a.updatedAt)}` : `posted ${when(a.postedAt)}`}{a.savedByName ? ` by ${a.savedByName}` : ""}
                  </div>
                </div>
                {a.status === "DRAFT" && <Button size="sm" disabled={busy} onClick={() => run(async () => onContinue(await load(a)))}>Continue</Button>}
                <Button size="sm" variant="ghost" title="Download Excel" disabled={busy} onClick={() => download(a)}><Download className="h-3.5 w-3.5" /></Button>
                {a.status === "DRAFT" && <Button size="sm" variant="ghost" className="text-destructive" title="Delete this saved count" disabled={busy} onClick={() => remove(a)}><Trash2 className="h-3.5 w-3.5" /></Button>}
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
