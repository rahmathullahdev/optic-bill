"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Search } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StockPagination } from "@/components/inventory/StockPagination";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { ApiProduct } from "@/services/product.service";
import { ApiCategory } from "@/services/category.service";
import { tracksInventory } from "@/lib/products/product-type";
import { sameCategoryId } from "@/lib/category-id";

/** Why the counted quantity differs from the system quantity. */
const AUDIT_REASONS = [
  { value: "correction", label: "Count correction" },
  { value: "damage", label: "Damaged / broken" },
  { value: "loss", label: "Lost / stolen" },
  { value: "expired", label: "Expired" },
] as const;

interface CountRow {
  counted: string;
  reason: string;
  notes: string;
}

/**
 * Physical stock audit: walk the shelves, type what is actually there, and
 * post the differences as stock adjustments in one go. Each difference becomes
 * an inventoryMovement with a reason code, which feeds the Loss & Damage report.
 */
export default function StockAuditPage() {
  const { data: productsRes, isLoading, refetch } = useFetch<{ success: boolean; data: ApiProduct[] }>("/products");
  const { data: catRes } = useFetch<{ success: boolean; data: ApiCategory[] }>("/categories");
  const products = useMemo(() => (productsRes?.data || []).filter((p) => p.isActive !== false && tracksInventory(p as any)), [productsRes]);
  const categories = catRes?.data || [];

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [rows, setRows] = useState<Record<string, CountRow>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [posting, setPosting] = useState(false);

  const systemQty = (p: ApiProduct) => Number((p as any).stockQuantity ?? p.stock ?? 0);
  const rowFor = (id: string): CountRow => rows[id] || { counted: "", reason: "correction", notes: "" };
  const diffOf = (p: ApiProduct) => {
    const r = rows[p.id];
    if (!r || r.counted === "") return null;
    const n = parseInt(r.counted, 10);
    return Number.isFinite(n) ? n - systemQty(p) : null;
  };
  const setRow = (id: string, patch: Partial<CountRow>) => setRows((all) => ({ ...all, [id]: { ...rowFor(id), ...patch } }));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== "all" && !sameCategoryId(p.categoryId, categoryFilter)) return false;
      if (q && ![p.name, p.sku, p.barcode].some((v) => String(v || "").toLowerCase().includes(q))) return false;
      if (onlyDiff) {
        const d = diffOf(p);
        if (d === null || d === 0) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, search, categoryFilter, onlyDiff, rows]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const pending = products.map((p) => ({ p, diff: diffOf(p) })).filter((x): x is { p: ApiProduct; diff: number } => x.diff !== null && x.diff !== 0);
  const shortage = pending.filter((x) => x.diff < 0).reduce((a, x) => a + -x.diff, 0);
  const excess = pending.filter((x) => x.diff > 0).reduce((a, x) => a + x.diff, 0);

  const post = async () => {
    if (pending.length === 0) return toast.info("No differences to post");
    setPosting(true);
    let ok = 0;
    const failed: string[] = [];
    for (const { p, diff } of pending) {
      const r = rowFor(p.id);
      const reasonLabel = AUDIT_REASONS.find((x) => x.value === r.reason)?.label || "Count correction";
      try {
        await fetchClient("/inventory/adjustments", {
          method: "POST",
          data: {
            productId: p.id,
            newQuantity: parseInt(r.counted, 10),
            adjustmentType: "ADJUSTMENT",
            reason: `Stock audit: ${reasonLabel}${r.notes.trim() ? ` - ${r.notes.trim()}` : ""} (counted ${r.counted}, system ${systemQty(p)}, diff ${diff > 0 ? "+" : ""}${diff})`,
            reasonCode: diff < 0 ? r.reason : "correction",
            source: "AUDIT",
          },
        });
        ok += 1;
      } catch (e: any) {
        failed.push(`${p.name}: ${e?.data?.message || e?.message || "failed"}`);
      }
    }
    setPosting(false);
    if (ok > 0) toast.success(`${ok} adjustment${ok === 1 ? "" : "s"} posted`);
    if (failed.length) toast.error(failed.slice(0, 3).join("\n"));
    setRows({});
    refetch();
  };

  return (
    <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}>
      <PageContainer title="Stock Audit" description="Count what is on the shelf, enter it here, and post the differences as adjustments.">
        <ProductHeader title="Physical Stock Count">
          <Button variant="outline" asChild>
            <Link href="/inventory/ledger">Adjustment History</Link>
          </Button>
          <Button id="audit-post" onClick={post} disabled={posting || pending.length === 0}>
            <ClipboardCheck className="mr-2 h-4 w-4" />
            {posting ? "Posting..." : `Post ${pending.length} adjustment${pending.length === 1 ? "" : "s"}`}
          </Button>
        </ProductHeader>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input id="audit-search" placeholder="Name, SKU or barcode" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-8" />
          </div>
          <Select value={categoryFilter} onValueChange={(v) => { setCategoryFilter(v || "all"); setPage(1); }}>
            <SelectTrigger id="audit-category" className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant={onlyDiff ? "default" : "outline"} size="sm" onClick={() => { setOnlyDiff((v) => !v); setPage(1); }}>
            Only differences
          </Button>
          <div className="ml-auto flex gap-2 text-sm">
            <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">Short: {shortage}</Badge>
            <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Excess: {excess}</Badge>
            <Badge variant="secondary">{pending.length} to post</Badge>
          </div>
        </div>

        <div className="rounded-md border bg-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">System</TableHead>
                <TableHead className="w-28">Counted</TableHead>
                <TableHead className="text-right">Diff</TableHead>
                <TableHead className="w-44">Reason</TableHead>
                <TableHead>Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Loading products...</TableCell></TableRow>
              ) : paged.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No products match.</TableCell></TableRow>
              ) : paged.map((p) => {
                const r = rowFor(p.id);
                const diff = diffOf(p);
                const cat = categories.find((c) => sameCategoryId(c.id, p.categoryId));
                return (
                  <TableRow key={p.id} data-testid="audit-row">
                    <TableCell>
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted-foreground font-mono">{p.sku || p.barcode || "—"}</div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{cat?.name || "—"}</TableCell>
                    <TableCell className="text-right font-mono">{systemQty(p)}</TableCell>
                    <TableCell>
                      <Input
                        id={`audit-count-${p.id}`}
                        type="number"
                        min="0"
                        className="h-8 w-24"
                        placeholder={String(systemQty(p))}
                        value={r.counted}
                        onChange={(e) => setRow(p.id, { counted: e.target.value })}
                      />
                    </TableCell>
                    <TableCell className={`text-right font-mono ${diff === null || diff === 0 ? "text-muted-foreground" : diff < 0 ? "text-red-600" : "text-green-600"}`}>
                      {diff === null ? "—" : diff > 0 ? `+${diff}` : diff}
                    </TableCell>
                    <TableCell>
                      {diff !== null && diff < 0 ? (
                        <Select value={r.reason} onValueChange={(v) => setRow(p.id, { reason: v || "correction" })}>
                          <SelectTrigger className="h-8 w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {AUDIT_REASONS.map((x) => <SelectItem key={x.value} value={x.value}>{x.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : diff !== null && diff > 0 ? (
                        <span className="text-xs text-muted-foreground">Count correction</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {diff !== null && diff !== 0 && (
                        <Input className="h-8" placeholder="Optional" value={r.notes} onChange={(e) => setRow(p.id, { notes: e.target.value })} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        {filtered.length > pageSize && (
          <div className="mt-4">
            <StockPagination
              currentPage={safePage}
              totalPages={totalPages}
              pageSize={pageSize}
              totalItems={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
            />
          </div>
        )}
      </PageContainer>
    </ProtectedRoute>
  );
}
