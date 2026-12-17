"use client";

import { useState } from "react";
import Link from "next/link";
import { StockPagination } from "@/components/inventory/StockPagination";
import { Input } from "@/components/ui/input";
import { PURCHASE_ADJUSTMENTS } from "@/lib/purchases/totals";
import { formatCurrency } from "@/lib/utils";

/** Costs and credits added to purchase bills after they were entered, newest first. */
export function PurchaseAdjustmentList({ purchases, vendorNameMap }: { purchases: any[]; vendorNameMap: Record<string, string> }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const words = search.trim().toLowerCase();
  const all = purchases
    .flatMap((p) => ((p.adjustments || []) as any[]).map((a, n) => ({
      id: `${p.id}-${n}`, bill: String(p.billNumber || p.purchaseOrderNumber || p.challanNumber || p.id), supplier: p.vendorName || vendorNameMap[String(p.vendorId || p.supplierId || "")] || "—",
      kind: PURCHASE_ADJUSTMENTS[a.type as keyof typeof PURCHASE_ADJUSTMENTS] || String(a.type), amount: Number(a.amount) || 0, notes: a.notes as string, date: String(a.recordedAt || ""),
    })))
    .sort((a, b) => b.date.localeCompare(a.date));
  const rows = all.filter((r) => !words || [r.bill, r.supplier, r.kind, r.notes].some((v) => String(v || "").toLowerCase().includes(words)));
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages);

  if (!all.length) return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No adjustments yet. Freight, fitting charges and supplier credits you add to a saved bill are listed here.</p>;
  return (
    <div className="space-y-3">
      <Input id="adjustment-search" placeholder="Supplier, bill number or remark" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <div className="divide-y divide-border rounded-lg border">
        {rows.slice((current - 1) * pageSize, current * pageSize).map((r) => (
          <div key={r.id} className="flex items-start gap-3 px-3 py-2 text-sm" data-testid="adjustment-row">
            <div className="min-w-0 flex-1">
              <Link href={`/purchases?search=${encodeURIComponent(r.bill)}`} className="font-medium hover:underline">{r.bill}</Link> <span className="text-muted-foreground">{r.supplier}</span>
              <div className="text-xs text-muted-foreground">{r.kind}{r.date ? `, ${new Date(r.date).toLocaleDateString("en-IN")}` : ""}{r.notes ? `. ${r.notes}` : ""}</div>
            </div>
            <div className={`whitespace-nowrap font-medium ${r.amount < 0 ? "text-emerald-600" : ""}`}>{r.amount < 0 ? "−" : "+"}{formatCurrency(Math.abs(r.amount))}</div>
          </div>
        ))}
        {!rows.length && <p className="p-6 text-center text-sm text-muted-foreground">No adjustment matches this search.</p>}
      </div>
      {rows.length > pageSize && <StockPagination currentPage={current} totalPages={pages} pageSize={pageSize} totalItems={rows.length} onPageChange={setPage} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} />}
    </div>
  );
}
