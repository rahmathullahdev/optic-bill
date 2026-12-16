"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/utils";
import { Play, Trash2 } from "lucide-react";

interface PendingPurchaseListProps {
  purchases: any[];
  vendorNameMap: Record<string, string>;
  onUpdated: () => void;
}

/** Draft purchase bills: entered but not yet received into stock. */
export function PendingPurchaseList({ purchases, vendorNameMap, onUpdated }: PendingPurchaseListProps) {
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [goneIds, setGoneIds] = useState<Set<string>>(new Set());

  const nameOf = (p: any) => p.vendorName || vendorNameMap[String(p.vendorId || p.supplierId || "")] || "No supplier yet";
  const qtyOf = (p: any) => (Array.isArray(p.items) ? p.items : []).reduce((s: number, i: any) => s + (Number(i.quantity) || 0), 0);
  const list = purchases.filter((p) => {
    if (goneIds.has(p.id)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const items: any[] = Array.isArray(p.items) ? p.items : [];
    return [p.billNumber, p.challanNumber, nameOf(p), ...items.map((i) => i.productName || "")].join(" ").toLowerCase().includes(q);
  });

  const discard = async (p: any) => {
    if (!window.confirm(`Discard the pending purchase${p.billNumber ? ` ${p.billNumber}` : ""} from ${nameOf(p)}? Nothing was received into stock.`)) return;
    setBusyId(p.id);
    try {
      await fetchClient(`/purchases/${encodeURIComponent(p.id)}`, { method: "DELETE" });
      toast.success("Pending purchase discarded");
      setGoneIds((s) => new Set(s).add(p.id));
      onUpdated();
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not discard");
    } finally {
      setBusyId(null);
    }
  };

  if (purchases.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg bg-muted/30">
        <p className="text-muted-foreground text-sm text-center">No pending purchases. Bills saved as draft from New Purchase show here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Input id="pending-purchase-search" className="h-8" placeholder="Search bill no, supplier, product" value={search} onChange={(e) => setSearch(e.target.value)} />
      <p className="text-sm text-muted-foreground">{list.length} pending purchase(s). Resume to add items and receive stock.</p>
      <div className="divide-y divide-border border rounded-lg">
        {list.map((p: any) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm" data-testid="pending-purchase-row">
            <div className="min-w-0 flex-1">
              <div className="font-medium truncate">{p.billNumber || p.challanNumber || "Untitled draft"} · {nameOf(p)}</div>
              <div className="text-xs text-muted-foreground">
                {new Date(p.purchaseDate || p.createdAt).toLocaleDateString("en-IN")} · {qtyOf(p)} unit(s) · {formatCurrency(Number(p.netAmount ?? p.totalAmount ?? 0))}
                {p.updatedAt ? ` · last saved ${new Date(p.updatedAt).toLocaleString("en-IN")}` : ""}
              </div>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/purchases/new?draft=${encodeURIComponent(String(p.id))}`}><Play className="h-3.5 w-3.5 mr-1" />Resume</Link>
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive" title="Discard draft" disabled={busyId === p.id} onClick={() => discard(p)} data-testid="pending-purchase-discard">
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
