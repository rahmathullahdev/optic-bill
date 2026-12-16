"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { StockPagination } from "@/components/inventory/StockPagination";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { formatCurrency } from "@/lib/utils";
import { History, Search, X, Pencil } from "lucide-react";

const fmtDate = (v?: string | null) => (v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");
const fmtDay = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-IN") : "—");

interface Snapshot {
  billNumber?: string | null;
  challanNumber?: string | null;
  purchaseDate?: string | null;
  vendorName?: string | null;
  notes?: string | null;
  taxRule?: string | null;
  items: any[];
  additionalDiscount: number;
  otherCost: number;
  netAmount: number;
}
interface EditEntry {
  editedAt: string;
  editedBy?: string;
  editedByName?: string;
  reason?: string;
  before: Snapshot;
  after: Snapshot;
}

/** Field-by-field difference of two bill versions, for the history dialog. */
function headerDiff(e: EditEntry) {
  const fields: [string, (s: Snapshot) => string][] = [
    ["Bill number", (s) => s.billNumber || "—"],
    ["Challan number", (s) => s.challanNumber || "—"],
    ["Bill date", (s) => fmtDay(s.purchaseDate)],
    ["Supplier", (s) => s.vendorName || "—"],
    ["Tax rule", (s) => s.taxRule || "—"],
    ["Notes", (s) => s.notes || "—"],
    ["Additional discount", (s) => formatCurrency(s.additionalDiscount || 0)],
    ["Other cost", (s) => formatCurrency(s.otherCost || 0)],
    ["Bill total", (s) => formatCurrency(s.netAmount || 0)],
  ];
  return fields.map(([label, pick]) => ({ label, before: pick(e.before), after: pick(e.after) })).filter((f) => f.before !== f.after);
}

function itemDiff(e: EditEntry) {
  const key = (it: any) => String(it.productId || it.productName);
  const before = new Map<string, any>();
  for (const it of e.before.items || []) before.set(key(it), { ...it, quantity: (before.get(key(it))?.quantity || 0) + (Number(it.quantity) || 0) });
  const after = new Map<string, any>();
  for (const it of e.after.items || []) after.set(key(it), { ...it, quantity: (after.get(key(it))?.quantity || 0) + (Number(it.quantity) || 0) });
  const rows: { name: string; qtyBefore: number; qtyAfter: number; costBefore: number; costAfter: number; retailBefore?: number; retailAfter?: number; kind: "added" | "removed" | "changed" | "same" }[] = [];
  for (const k of new Set([...before.keys(), ...after.keys()])) {
    const b = before.get(k);
    const a = after.get(k);
    const row = {
      name: a?.productName || b?.productName || k,
      qtyBefore: Number(b?.quantity) || 0,
      qtyAfter: Number(a?.quantity) || 0,
      costBefore: Number(b?.unitCost) || 0,
      costAfter: Number(a?.unitCost) || 0,
      retailBefore: b?.retailPrice,
      retailAfter: a?.retailPrice,
      kind: (!b ? "added" : !a ? "removed" : "same") as "added" | "removed" | "changed" | "same",
    };
    if (row.kind === "same" && (row.qtyBefore !== row.qtyAfter || row.costBefore !== row.costAfter || row.retailBefore !== row.retailAfter)) row.kind = "changed";
    rows.push(row);
  }
  return rows.sort((x, y) => (x.kind === "same" ? 1 : 0) - (y.kind === "same" ? 1 : 0));
}

export default function PurchaseEditHistoryPage() {
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [editedFrom, setEditedFrom] = useState("");
  const [editedTo, setEditedTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [open, setOpen] = useState<any | null>(null);
  const debounced = useDebounce(search, 300);

  const query = useMemo(() => {
    const q = new URLSearchParams({ edited: "1" });
    if (debounced.trim()) q.set("search", debounced.trim());
    if (dateFrom) q.set("dateFrom", dateFrom);
    if (dateTo) q.set("dateTo", dateTo);
    return `/purchases?${q.toString()}`;
  }, [debounced, dateFrom, dateTo]);
  const { data, isLoading, error } = useFetch<{ success: boolean; data: any[] }>(query);

  const rows = useMemo(() => {
    const list = (data?.data || []).filter((p: any) => {
      const last = p.lastEditedAt || p.editHistory?.[p.editHistory.length - 1]?.editedAt;
      if (editedFrom && (!last || last < new Date(`${editedFrom}T00:00:00`).toISOString())) return false;
      if (editedTo && (!last || last > new Date(`${editedTo}T23:59:59.999`).toISOString())) return false;
      return true;
    });
    return list.sort((a: any, b: any) => String(b.lastEditedAt || "").localeCompare(String(a.lastEditedAt || "")));
  }, [data, editedFrom, editedTo]);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const hasFilter = !!(search || dateFrom || dateTo || editedFrom || editedTo);
  const th = "px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider";

  return (
    <PageContainer title="Purchase Edit History" description="Every completed bill that was changed after it was received, with the version before and after each edit.">
      <div className="flex flex-col lg:flex-row lg:items-end gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search supplier, bill number or product" className="pl-8" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} data-testid="edit-history-search" />
          {search && (
            <Button variant="ghost" size="icon" className="absolute right-1 top-1 h-7 w-7 text-muted-foreground" onClick={() => setSearch("")}><X className="h-4 w-4" /></Button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label className="text-xs text-muted-foreground" htmlFor="eh-date-from">Purchase date from</Label><Input id="eh-date-from" type="date" className="w-[150px]" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground" htmlFor="eh-date-to">to</Label><Input id="eh-date-to" type="date" className="w-[150px]" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground" htmlFor="eh-edited-from">Last edited from</Label><Input id="eh-edited-from" type="date" className="w-[150px]" value={editedFrom} onChange={(e) => setEditedFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground" htmlFor="eh-edited-to">to</Label><Input id="eh-edited-to" type="date" className="w-[150px]" value={editedTo} onChange={(e) => setEditedTo(e.target.value)} /></div>
          {hasFilter && <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); setEditedFrom(""); setEditedTo(""); setPage(1); }}><X className="mr-1 h-4 w-4" />Clear</Button>}
        </div>
      </div>

      {isLoading ? (
        <div className="text-muted-foreground text-sm py-8 text-center">Loading…</div>
      ) : error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20">Failed to load.</div>
      ) : rows.length === 0 ? (
        <EmptyState title={hasFilter ? "No edited bills match" : "No bills have been edited"} description="When a completed purchase bill is changed from Purchase Bills → Edit, the old and new versions are listed here." icon={History} />
      ) : (
        <div className="rounded-xl border border-border overflow-x-auto shadow-sm">
          <table className="min-w-full divide-y divide-border" data-testid="edit-history-table">
            <thead className="bg-muted/50">
              <tr>
                <th className={th}>Supplier</th>
                <th className={th}>Bill No</th>
                <th className={th}>Purchase date</th>
                <th className={th}>Created</th>
                <th className={th}>Last edited</th>
                <th className={th}>Edited by</th>
                <th className={`${th} text-right`}>Edits</th>
                <th className={`${th} text-right`}>Bill total</th>
                <th className={`${th} text-right`}>Action</th>
              </tr>
            </thead>
            <tbody className="bg-card divide-y divide-border">
              {visible.map((p: any) => {
                const hist: EditEntry[] = p.editHistory || [];
                const last = hist[hist.length - 1];
                return (
                  <tr key={p.id} className="hover:bg-muted/30" data-testid="edit-history-row">
                    <td className="px-4 py-3 text-sm">{p.vendorName || "—"}</td>
                    <td className="px-4 py-3 text-sm font-mono">{p.billNumber || p.purchaseOrderNumber || "—"}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{fmtDay(p.purchaseDate || p.createdAt)}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{fmtDay(p.createdAt)}</td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">{fmtDate(p.lastEditedAt || last?.editedAt)}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{last?.editedByName || last?.editedBy || "—"}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{hist.length}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{formatCurrency(Number(p.netAmount ?? p.totalAmount) || 0)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <Button size="sm" variant="outline" onClick={() => setOpen(p)} data-testid="edit-history-view"><History className="h-3.5 w-3.5 mr-1" />View History</Button>
                      <Button size="sm" variant="ghost" asChild><Link href={`/purchases/new?edit=${encodeURIComponent(p.id)}`}><Pencil className="h-3.5 w-3.5 mr-1" />Edit</Link></Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <StockPagination currentPage={safePage} totalPages={totalPages} pageSize={pageSize} totalItems={rows.length} onPageChange={setPage} onPageSizeChange={(s) => { setPageSize(s); setPage(1); }} />
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto" id="edit-history-dialog">
          <DialogHeader>
            <DialogTitle>Edit history · {open?.billNumber || open?.purchaseOrderNumber}</DialogTitle>
            <DialogDescription>{open?.vendorName} · {(open?.editHistory || []).length} edit(s), newest first.</DialogDescription>
          </DialogHeader>
          <div className="space-y-6">
            {[...((open?.editHistory || []) as EditEntry[])].reverse().map((e, idx) => {
              const hd = headerDiff(e);
              const items = itemDiff(e);
              const changedItems = items.filter((r) => r.kind !== "same");
              return (
                <div key={idx} className="rounded-lg border border-border p-3 space-y-3" data-testid="edit-history-entry">
                  <div className="flex flex-wrap justify-between gap-2 text-sm">
                    <span className="font-medium">{fmtDate(e.editedAt)} · {e.editedByName || e.editedBy || "—"}</span>
                    <span className="font-mono">{formatCurrency(e.before.netAmount || 0)} → {formatCurrency(e.after.netAmount || 0)}</span>
                  </div>
                  {e.reason && <p className="text-sm text-muted-foreground">Reason: {e.reason}</p>}
                  {hd.length > 0 && (
                    <table className="w-full text-sm">
                      <thead><tr className="text-xs uppercase text-muted-foreground"><th className="text-left py-1">Field</th><th className="text-left py-1">Before</th><th className="text-left py-1">After</th></tr></thead>
                      <tbody>{hd.map((f) => <tr key={f.label} className="border-t border-border"><td className="py-1 pr-2 text-muted-foreground">{f.label}</td><td className="py-1 pr-2 line-through decoration-destructive/60">{f.before}</td><td className="py-1 font-medium">{f.after}</td></tr>)}</tbody>
                    </table>
                  )}
                  {changedItems.length > 0 ? (
                    <table className="w-full text-sm">
                      <thead><tr className="text-xs uppercase text-muted-foreground"><th className="text-left py-1">Item</th><th className="text-right py-1">Qty</th><th className="text-right py-1">Purchase price</th><th className="text-right py-1">Retail</th><th className="text-left py-1 pl-2">Change</th></tr></thead>
                      <tbody>
                        {changedItems.map((r) => (
                          <tr key={r.name} className="border-t border-border">
                            <td className="py-1 pr-2">{r.name}</td>
                            <td className="py-1 text-right font-mono">{r.qtyBefore !== r.qtyAfter ? `${r.qtyBefore} → ${r.qtyAfter}` : r.qtyAfter}</td>
                            <td className="py-1 text-right font-mono">{r.costBefore !== r.costAfter ? `${formatCurrency(r.costBefore)} → ${formatCurrency(r.costAfter)}` : formatCurrency(r.costAfter)}</td>
                            <td className="py-1 text-right font-mono">{r.retailBefore !== r.retailAfter ? `${r.retailBefore ? formatCurrency(r.retailBefore) : "—"} → ${r.retailAfter ? formatCurrency(r.retailAfter) : "—"}` : r.retailAfter ? formatCurrency(r.retailAfter) : "—"}</td>
                            <td className="py-1 pl-2 capitalize text-muted-foreground">{r.kind}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-xs text-muted-foreground">Items unchanged.</p>
                  )}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
