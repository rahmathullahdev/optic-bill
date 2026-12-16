"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Search, ScanBarcode, Download } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { exportToCSV } from "@/lib/export";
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

  // Audit by barcode list: paste or upload the scanner output (one barcode per
  // line, or "barcode,qty"); matched products get their counted quantity,
  // unknown barcodes are listed as invalid, and unscanned products in the
  // current category can be marked missing (counted 0).
  const [scanOpen, setScanOpen] = useState(false);
  const [scanText, setScanText] = useState("");
  const [markMissing, setMarkMissing] = useState(false);
  const [scanResult, setScanResult] = useState<{ matched: { barcode: string; name: string; sku: string; scanned: number; system: number }[]; invalid: { barcode: string; scanned: number }[]; missing: { barcode: string; name: string; sku: string; system: number }[] } | null>(null);

  const parseScanList = (text: string): Map<string, number> => {
    const counts = new Map<string, number>();
    text.split(/\r?\n/).forEach((line, idx) => {
      const cells = line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
      const code = cells[0];
      if (!code) return;
      if (idx === 0 && /^(barcode|code|sku)$/i.test(code)) return; // CSV header
      const qty = cells[1] && /^\d+$/.test(cells[1]) ? parseInt(cells[1], 10) : 1;
      counts.set(code, (counts.get(code) || 0) + qty);
    });
    return counts;
  };

  const applyScanList = () => {
    const counts = parseScanList(scanText);
    if (counts.size === 0) return toast.error("Paste or upload at least one barcode");
    const byCode = new Map<string, ApiProduct>();
    products.forEach((p) => {
      if (p.barcode) byCode.set(String(p.barcode).trim().toLowerCase(), p);
      if (p.sku) byCode.set(String(p.sku).trim().toLowerCase(), p);
    });
    const matched: { barcode: string; name: string; sku: string; scanned: number; system: number }[] = [];
    const invalid: { barcode: string; scanned: number }[] = [];
    const next: Record<string, CountRow> = { ...rows };
    const scannedIds = new Set<string>();
    counts.forEach((qty, code) => {
      const p = byCode.get(code.toLowerCase());
      if (!p) return invalid.push({ barcode: code, scanned: qty });
      const prev = scannedIds.has(p.id) ? parseInt(next[p.id]?.counted || "0", 10) || 0 : 0;
      scannedIds.add(p.id);
      next[p.id] = { ...rowFor(p.id), counted: String(prev + qty) };
      matched.push({ barcode: code, name: p.name, sku: p.sku || "", scanned: prev + qty, system: systemQty(p) });
    });
    const scope = products.filter((p) => categoryFilter === "all" || sameCategoryId(p.categoryId, categoryFilter));
    const missing = scope.filter((p) => !scannedIds.has(p.id) && systemQty(p) > 0).map((p) => ({ barcode: p.barcode || "", name: p.name, sku: p.sku || "", system: systemQty(p) }));
    if (markMissing) {
      scope.forEach((p) => { if (!scannedIds.has(p.id)) next[p.id] = { ...rowFor(p.id), counted: "0", reason: "loss" }; });
    }
    setRows(next);
    setScanResult({ matched, invalid, missing });
    setPage(1);
    toast.success(`${matched.length} matched, ${invalid.length} invalid, ${missing.length} not scanned`);
  };

  const onScanFile = (file: File | null) => {
    if (!file) return;
    file.text().then((t) => setScanText((prev) => (prev ? prev + "\n" + t : t))).catch(() => toast.error("Could not read the file"));
  };

  const downloadScan = (kind: "matched" | "invalid" | "missing") => {
    if (!scanResult) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === "matched") exportToCSV(scanResult.matched, [{ header: "Barcode", key: "barcode" }, { header: "Product", key: "name" }, { header: "SKU", key: "sku" }, { header: "Scanned", key: "scanned" }, { header: "System", key: "system" }], `audit_matched_${stamp}`);
    if (kind === "invalid") exportToCSV(scanResult.invalid, [{ header: "Barcode", key: "barcode" }, { header: "Scanned", key: "scanned" }], `audit_invalid_${stamp}`);
    if (kind === "missing") exportToCSV(scanResult.missing, [{ header: "Barcode", key: "barcode" }, { header: "Product", key: "name" }, { header: "SKU", key: "sku" }, { header: "System", key: "system" }], `audit_missing_${stamp}`);
  };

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
          <Button variant="outline" id="audit-scan-open" onClick={() => setScanOpen(true)}>
            <ScanBarcode className="mr-2 h-4 w-4" /> Audit by Barcode List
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

        {scanResult && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm" data-testid="audit-scan-summary">
            <span className="font-medium">Barcode list:</span>
            <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Matched {scanResult.matched.length}</Badge>
            <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200">Invalid {scanResult.invalid.length}</Badge>
            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">Not scanned {scanResult.missing.length}</Badge>
            <div className="ml-auto flex gap-1">
              <Button variant="ghost" size="sm" className="h-7" onClick={() => downloadScan("matched")}><Download className="h-3.5 w-3.5 mr-1" />Matched</Button>
              <Button variant="ghost" size="sm" className="h-7" onClick={() => downloadScan("invalid")} disabled={!scanResult.invalid.length}><Download className="h-3.5 w-3.5 mr-1" />Invalid</Button>
              <Button variant="ghost" size="sm" className="h-7" onClick={() => downloadScan("missing")} disabled={!scanResult.missing.length}><Download className="h-3.5 w-3.5 mr-1" />Not scanned</Button>
              <Button variant="ghost" size="sm" className="h-7" onClick={() => { setScanResult(null); setRows({}); }}>Clear</Button>
            </div>
          </div>
        )}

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
        <Dialog open={scanOpen} onOpenChange={setScanOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Audit by barcode list</DialogTitle>
              <DialogDescription>Paste the scanner output or upload a CSV: one barcode per line, optionally followed by a quantity. Each line counts as one unit unless a quantity is given.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Textarea id="audit-scan-text" rows={8} placeholder={"100245\n100245\n100311,3"} value={scanText} onChange={(e) => setScanText(e.target.value)} className="font-mono text-xs" />
              <div className="flex flex-wrap items-center gap-3">
                <Input id="audit-scan-file" type="file" accept=".csv,.txt" className="h-8 w-auto text-xs" onChange={(e) => onScanFile(e.target.files?.[0] || null)} />
                <Button variant="ghost" size="sm" className="h-8" onClick={() => exportToCSV([{ barcode: "100245", qty: 1 }], [{ header: "barcode", key: "barcode" }, { header: "qty", key: "qty" }], "audit_barcode_format")}>
                  <Download className="h-3.5 w-3.5 mr-1" />CSV format
                </Button>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox id="audit-mark-missing" checked={markMissing} onCheckedChange={(v) => setMarkMissing(!!v)} />
                Mark unscanned products {categoryFilter !== "all" ? "in this category" : ""} as missing (counted 0)
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setScanOpen(false)}>Cancel</Button>
              <Button id="audit-scan-apply" onClick={() => { applyScanList(); setScanOpen(false); }}>Apply to count</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContainer>
    </ProtectedRoute>
  );
}
