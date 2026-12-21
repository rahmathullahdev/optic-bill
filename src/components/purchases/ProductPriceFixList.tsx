"use client";

import { useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StockPagination } from "@/components/inventory/StockPagination";
import { DateRangeFields, datesFor, inDates } from "@/components/accounts/DateRange";
import { fetchClient } from "@/lib/api-client";

interface ProductPriceFixListProps {
  products: any[];
  /** Which price is missing on these products. */
  field: "costPrice" | "sellingPrice";
  idPrefix: string;
  emptyText: string;
  /** Heading line; defaults to the "needs attention" wording. */
  intro?: string;
  onFixed: (productId: string) => void;
  /** Offers a search and the date the product was added, for long lists. */
  searchable?: boolean;
}

/**
 * Products missing a price, each with an inline ₹ box so the value can be
 * entered right here instead of opening the product editor. Saving a selling
 * price also fills an empty MRP so the item becomes billable at once.
 */
export function ProductPriceFixList({ products: all, field, idPrefix, emptyText, intro, onFixed, searchable }: ProductPriceFixListProps) {
  const [search, setSearch] = useState("");
  const [dates, setDates] = useState(() => datesFor("all"));
  const words = search.trim().toLowerCase();
  const products = all.filter((p) => inDates(p.createdAt, dates) && (!words || [p.name, p.sku, p.barcode, p.brand || p.attributes?.brand, p.trayNo].some((v) => String(v || "").toLowerCase().includes(words))));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const totalPages = Math.max(1, Math.ceil(products.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = products.slice((safePage - 1) * pageSize, safePage * pageSize);

  const save = async (p: any) => {
    const rupees = parseFloat(drafts[p.id] || "");
    if (!Number.isFinite(rupees) || rupees <= 0) return toast.error("Enter a price above zero");
    const paise = Math.round(rupees * 100);
    const patch: Record<string, any> = { [field]: paise };
    if (field === "sellingPrice" && !(Number(p.mrp) > 0)) patch.mrp = paise;
    setSavingId(p.id);
    try {
      await fetchClient(`/products/${encodeURIComponent(p.id)}`, { method: "PUT", data: patch });
      toast.success(`${p.name}: price saved`);
      onFixed(p.id);
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not save price");
    } finally {
      setSavingId(null);
    }
  };

  if (all.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg bg-muted/30">
        <p className="text-muted-foreground text-sm text-center">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {searchable && (
        <div className="flex flex-wrap items-center gap-2">
          <Input id={`${idPrefix}-search`} className="w-full sm:w-64" placeholder="Product, code, barcode or brand" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          <DateRangeFields value={dates} onChange={(d) => { setDates(d); setPage(1); }} allowAll />
        </div>
      )}
      <p className="text-sm text-muted-foreground">{intro || `${products.length} product(s) need attention. Type the price and press Enter.${dates.startDate || dates.endDate ? " Dates are when the product was added." : ""}`}</p>
      {products.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No product matches this search.</p>}
      <div className={products.length ? "divide-y divide-border border rounded-lg" : "hidden"}>
        {paged.map((p: any) => (
          <div key={p.id} className="flex items-center gap-2 px-3 py-2 text-sm" data-testid={`${idPrefix}-row`}>
            <div className="min-w-0 flex-1">
              <RecordLink href={`/products/${p.id}/edit`} className="font-medium truncate block hover:underline">{p.name}</RecordLink>
              <div className="text-xs text-muted-foreground font-mono">{p.sku || p.barcode || "—"}</div>
            </div>
            <div className="relative w-28">
              <span className="absolute left-2 top-1.5 text-muted-foreground text-sm">₹</span>
              <Input
                id={`${idPrefix}-${p.id}`}
                type="number"
                min="0"
                step="0.01"
                className="pl-6 h-8"
                placeholder={Number(p[field]) > 0 ? (Number(p[field]) / 100).toFixed(2) : "0.00"}
                value={drafts[p.id] ?? ""}
                onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(p); } }}
              />
            </div>
            <Button size="sm" variant="outline" disabled={savingId === p.id} onClick={() => save(p)}>
              {savingId === p.id ? "Saving..." : "Save"}
            </Button>
          </div>
        ))}
      </div>
      {products.length > pageSize && (
        <StockPagination
          currentPage={safePage}
          totalPages={totalPages}
          pageSize={pageSize}
          totalItems={products.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      )}
    </div>
  );
}
