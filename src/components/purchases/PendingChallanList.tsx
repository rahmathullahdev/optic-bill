"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/utils";

interface PendingChallanListProps {
  purchases: any[];
  vendorNameMap: Record<string, string>;
  onUpdated: () => void;
}

/** Purchases received on a delivery challan and still waiting for the supplier's tax invoice number. */
export function isPendingChallan(p: any): boolean {
  return Boolean(String(p.challanNumber || "").trim()) && !String(p.billNumber || "").trim() && String(p.status || "COMPLETED").toUpperCase() !== "DRAFT";
}

export function PendingChallanList({ purchases, vendorNameMap, onUpdated }: PendingChallanListProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const pending = purchases.filter((p) => !doneIds.has(p.id));

  const save = async (p: any) => {
    const billNumber = (drafts[p.id] || "").trim();
    if (!billNumber) return toast.error("Enter the supplier's bill number");
    setSavingId(p.id);
    try {
      await fetchClient(`/purchases/${encodeURIComponent(p.id)}`, { method: "PUT", data: { billNumber } });
      toast.success(`Challan ${p.challanNumber} linked to bill ${billNumber}`);
      setDoneIds((s) => new Set(s).add(p.id));
      onUpdated();
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not save bill number");
    } finally {
      setSavingId(null);
    }
  };

  if (pending.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg bg-muted/30">
        <p className="text-muted-foreground text-sm text-center">No challans are waiting for a bill number.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{pending.length} challan(s) received without a tax invoice. Enter the bill number once it arrives.</p>
      <div className="divide-y divide-border border rounded-lg">
        {pending.map((p: any) => (
          <div key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm" data-testid="pending-challan-row">
            <div className="min-w-0 flex-1">
              <div className="font-medium truncate">
                Challan {p.challanNumber} · {p.vendorName || vendorNameMap[String(p.vendorId || p.supplierId || "")] || "Supplier"}
              </div>
              <div className="text-xs text-muted-foreground">
                {new Date(p.purchaseDate || p.createdAt).toLocaleDateString()} · {formatCurrency(Number(p.netAmount ?? p.totalAmount ?? 0))}
              </div>
            </div>
            <Input
              id={`challan-bill-${p.id}`}
              className="h-8 w-36"
              placeholder="Bill number"
              value={drafts[p.id] ?? ""}
              onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(p); } }}
            />
            <Button size="sm" variant="outline" disabled={savingId === p.id} onClick={() => save(p)}>
              {savingId === p.id ? "Saving..." : "Save"}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
