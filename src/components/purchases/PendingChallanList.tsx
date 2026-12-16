"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { fetchClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/utils";
import { Pencil, Trash2, X } from "lucide-react";

interface PendingChallanListProps {
  purchases: any[];
  vendorNameMap: Record<string, string>;
  onUpdated: () => void;
}

/** Purchases received on a delivery challan and still waiting for the supplier's tax invoice number. */
export function isPendingChallan(p: any): boolean {
  const status = String(p.status || "COMPLETED").toUpperCase();
  return Boolean(String(p.challanNumber || "").trim()) && !String(p.billNumber || "").trim() && status !== "DRAFT" && status !== "CANCELLED";
}

export function PendingChallanList({ purchases, vendorNameMap, onUpdated }: PendingChallanListProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [toDelete, setToDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const nameOf = (p: any) => p.vendorName || vendorNameMap[String(p.vendorId || p.supplierId || "")] || "Supplier";
  const suppliers = useMemo(() => [...new Set(purchases.map(nameOf))].sort(), [purchases]); // eslint-disable-line react-hooks/exhaustive-deps
  const pending = purchases.filter((p) => {
    if (doneIds.has(p.id)) return false;
    if (supplier && nameOf(p) !== supplier) return false;
    const d = String(p.purchaseDate || p.createdAt || "").slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const items: any[] = Array.isArray(p.items) ? p.items : [];
      const hay = [p.challanNumber, nameOf(p), ...items.map((i) => i.productName || "")].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const hasFilter = !!(search || supplier || dateFrom || dateTo);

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

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await fetchClient(`/purchases/${encodeURIComponent(toDelete.id)}?reason=${encodeURIComponent("Challan deleted")}`, { method: "DELETE" });
      toast.success(`Challan ${toDelete.challanNumber} cancelled; stock taken back out`);
      setDoneIds((s) => new Set(s).add(toDelete.id));
      setToDelete(null);
      onUpdated();
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not delete challan");
    } finally {
      setDeleting(false);
    }
  };

  const qtyOf = (p: any) => (Array.isArray(p.items) ? p.items : []).reduce((s: number, i: any) => s + (Number(i.quantity) || 0), 0);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="space-y-1 col-span-2 lg:col-span-1">
          <Label className="text-xs text-muted-foreground" htmlFor="challan-search">Search</Label>
          <Input id="challan-search" className="h-8" placeholder="Challan no, supplier, product" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="space-y-1 col-span-2 lg:col-span-1">
          <Label className="text-xs text-muted-foreground">Supplier</Label>
          <Select value={supplier || "all"} onValueChange={(v) => setSupplier(!v || v === "all" ? "" : v)}>
            <SelectTrigger id="challan-supplier" className="h-8 w-full"><SelectValue placeholder="All suppliers" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All suppliers</SelectItem>
              {suppliers.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground" htmlFor="challan-from">Challan date from</Label>
          <Input id="challan-from" type="date" className="h-8" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground" htmlFor="challan-to">to</Label>
          <Input id="challan-to" type="date" className="h-8" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
      </div>
      {hasFilter && (
        <Button variant="ghost" size="sm" className="h-7" onClick={() => { setSearch(""); setSupplier(""); setDateFrom(""); setDateTo(""); }}><X className="h-3.5 w-3.5 mr-1" />Clear filters</Button>
      )}

      {pending.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg bg-muted/30">
          <p className="text-muted-foreground text-sm text-center">{hasFilter ? "No pending challan matches these filters." : "No challans are waiting for a bill number."}</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{pending.length} challan(s) received without a tax invoice. Enter the bill number once it arrives, or open the challan to change its items.</p>
          <div className="divide-y divide-border border rounded-lg">
            {pending.map((p: any) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm" data-testid="pending-challan-row">
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">
                    Challan {p.challanNumber} · {nameOf(p)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {new Date(p.purchaseDate || p.createdAt).toLocaleDateString("en-IN")} · {qtyOf(p)} unit(s) · {formatCurrency(Number(p.netAmount ?? p.totalAmount ?? 0))}
                    {p.createdAt && p.purchaseDate && String(p.createdAt).slice(0, 10) !== String(p.purchaseDate).slice(0, 10) ? ` · added ${new Date(p.createdAt).toLocaleDateString("en-IN")}` : ""}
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
                <Button size="sm" variant="ghost" asChild title="Update purchase details">
                  <Link href={`/purchases/new?edit=${encodeURIComponent(String(p.id))}`}><Pencil className="h-3.5 w-3.5" /></Link>
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive" title="Delete challan" onClick={() => setToDelete(p)} data-testid="challan-delete">
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        </>
      )}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete challan {toDelete?.challanNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              The {toDelete ? qtyOf(toDelete) : 0} unit(s) received on this challan are taken back out of stock and {toDelete ? nameOf(toDelete) : "the supplier"}&apos;s total is reduced by {formatCurrency(Number(toDelete?.netAmount ?? toDelete?.totalAmount ?? 0))}. The challan is kept as cancelled.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Keep</AlertDialogCancel>
            <AlertDialogAction onClick={(e: React.MouseEvent) => { e.preventDefault(); remove(); }} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" id="challan-delete-confirm">
              {deleting ? "Deleting…" : "Delete challan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
