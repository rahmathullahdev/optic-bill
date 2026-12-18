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
import { challanLines, type ChallanLine } from "@/lib/purchases/challan";
import { sameCategoryId } from "@/lib/category-id";
import type { ApiCategory } from "@/services/category.service";

type View = "challan" | "product" | "item";
const VIEWS: Record<View, string> = { challan: "Challans", product: "Products", item: "Items" };
const SALE = { all: "Any", done: "All sold", part: "Partly sold", none: "Not sold yet" } as const;
type Sale = keyof typeof SALE;

const total = (lines: ChallanLine[], key: "quantity" | "sold" | "value") => lines.reduce((s, l) => s + l[key], 0);
function saleOf(lines: ChallanLine[]): Sale {
  const sold = total(lines, "sold");
  return sold <= 0 ? "none" : sold >= total(lines, "quantity") ? "done" : "part";
}

interface PendingChallanListProps {
  /** The pending challans. */
  purchases: any[];
  /** Everything needed to tell how much of a challan is sold. */
  stock: { purchases: any[]; returns: any[]; products: any[] };
  categories: ApiCategory[];
  vendorNameMap: Record<string, string>;
  onUpdated: () => void;
}

export function PendingChallanList({ purchases, stock, categories, vendorNameMap, onUpdated }: PendingChallanListProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [supplier, setSupplier] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [category, setCategory] = useState("all");
  const [sale, setSale] = useState<Sale>("all");
  const [view, setView] = useState<View>("challan");
  const [toDelete, setToDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const nameOf = (p: any) => p.vendorName || vendorNameMap[String(p.vendorId || p.supplierId || "")] || "Supplier";
  const suppliers = useMemo(() => [...new Set(purchases.map(nameOf))].sort(), [purchases]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => challanLines(purchases, stock), [purchases, stock]);
  /** The lines of a challan that are of the chosen product type. */
  const linesOf = (p: any) => (lines.get(String(p.id)) || []).filter((l) => category === "all" || sameCategoryId(l.categoryId, category));
  const pending = purchases.filter((p) => {
    if (doneIds.has(p.id)) return false;
    if (supplier && nameOf(p) !== supplier) return false;
    const d = String(p.purchaseDate || p.createdAt || "").slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    if (category !== "all" && !linesOf(p).length) return false;
    if (sale !== "all" && saleOf(linesOf(p)) !== sale) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const items: any[] = Array.isArray(p.items) ? p.items : [];
      const hay = [p.challanNumber, nameOf(p), ...items.map((i) => i.productName || "")].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const hasFilter = !!(search || supplier || dateFrom || dateTo || category !== "all" || sale !== "all");
  const items = pending.flatMap((p) => linesOf(p).map((l) => ({ ...l, p })));
  const products = [...items.reduce((m, l) => m.set(l.productId, [...(m.get(l.productId) || []), l]), new Map<string, typeof items>()).values()]
    .sort((a, b) => a[0].name.localeCompare(b[0].name));
  const soldText = (ls: ChallanLine[]) => ({ all: "", done: " · all sold", part: ` · ${total(ls, "sold")} of ${total(ls, "quantity")} sold`, none: "" })[saleOf(ls)];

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
      <div className="grid grid-cols-2 2xl:grid-cols-4 gap-2">
        <div className="space-y-1 col-span-2 sm:col-span-1">
          <Label className="text-xs text-muted-foreground" htmlFor="challan-search">Search</Label>
          <Input id="challan-search" className="h-8" placeholder="Challan no, supplier, product" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="space-y-1 col-span-2 sm:col-span-1">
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
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">Product type</Label>
          <Select value={category} onValueChange={(v) => setCategory(v || "all")}>
            <SelectTrigger id="challan-category" className="h-8 w-full"><SelectValue>{category === "all" ? "All types" : categories.find((c) => sameCategoryId(c.id, category))?.name}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {categories.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground" title="Worked out from the stock left, taking the oldest goods as sold first.">Sold already?</Label>
          <Select value={sale} onValueChange={(v) => setSale((v as Sale) || "all")}>
            <SelectTrigger id="challan-sale" className="h-8 w-full"><SelectValue>{SALE[sale]}</SelectValue></SelectTrigger>
            <SelectContent>{(Object.keys(SALE) as Sale[]).map((k) => <SelectItem key={k} value={k}>{SALE[k]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {hasFilter && (
        <Button variant="ghost" size="sm" className="h-7" onClick={() => { setSearch(""); setSupplier(""); setDateFrom(""); setDateTo(""); setCategory("all"); setSale("all"); }}><X className="h-3.5 w-3.5 mr-1" />Clear filters</Button>
      )}

      {pending.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg bg-muted/30">
          <p className="text-muted-foreground text-sm text-center">{hasFilter ? "No pending challan matches these filters." : "No challans are waiting for a bill number."}</p>
        </div>
      ) : (
        <>
          <div className="flex gap-1">
            {(Object.keys(VIEWS) as View[]).map((v) => <Button key={v} size="sm" className="h-7" variant={view === v ? "default" : "outline"} onClick={() => setView(v)} data-testid={`challan-view-${v}`}>{VIEWS[v]}</Button>)}
          </div>
          <p className="text-sm text-muted-foreground">{pending.length} challan(s) received without a tax invoice. Enter the bill number once it arrives, or open the challan to change its items.</p>
          {view !== "challan" && (
            <div className="divide-y divide-border border rounded-lg">
              {view === "product" ? products.map((ls) => (
                <div key={ls[0].productId} className="px-3 py-2 text-sm" data-testid="challan-product-row">
                  <div className="font-medium truncate">{ls[0].name}</div>
                  <div className="text-xs text-muted-foreground">{total(ls, "quantity")} unit(s){soldText(ls)} · {formatCurrency(total(ls, "value"))} · challan {[...new Set(ls.map((l) => l.p.challanNumber))].join(", ")}</div>
                </div>
              )) : items.map((l) => (
                <div key={`${l.p.id}-${l.productId}`} className="px-3 py-2 text-sm" data-testid="challan-item-row">
                  <div className="font-medium truncate">{l.name}</div>
                  <div className="text-xs text-muted-foreground">Challan {l.p.challanNumber} · {nameOf(l.p)} · {new Date(l.p.purchaseDate || l.p.createdAt).toLocaleDateString("en-IN")} · {l.quantity} unit(s){soldText([l])} · {formatCurrency(l.value)}</div>
                </div>
              ))}
            </div>
          )}
          {view === "challan" && <div className="divide-y divide-border border rounded-lg">
            {pending.map((p: any) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm" data-testid="pending-challan-row">
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">
                    Challan {p.challanNumber} · {nameOf(p)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {new Date(p.purchaseDate || p.createdAt).toLocaleDateString("en-IN")} · {qtyOf(p)} unit(s){soldText(linesOf(p))} · {formatCurrency(Number(p.netAmount ?? p.totalAmount ?? 0))}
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
          </div>}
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
