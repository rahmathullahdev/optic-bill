"use client";

import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { useSearchParams } from "next/navigation";
import { Printer, Search } from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { toast } from "sonner";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { StockPagination } from "@/components/inventory/StockPagination";
import { PageContainer } from "@/components/layout/PageContainer";
import { BarcodeLabels, labelOptions, labelPageStyle } from "@/components/purchases/BarcodeLabels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { fetchClient } from "@/lib/api-client";
import { UNIT_STATUS, type StockUnit, type UnitStatus } from "@/lib/inventory/unit-types";
import type { ApiSettings } from "@/services/settings.service";

type Piece = StockUnit & { sku?: string; sellingPrice: number; mrp: number };
const VIEWS = { all: "All pieces", unprinted: "Labels to print", ...UNIT_STATUS } as const;
type View = keyof typeof VIEWS;
const when = (v: string) => new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

function Pieces() {
  const params = useSearchParams();
  const productId = params.get("productId") || "";
  const [search, setSearch] = useState(params.get("search") || "");
  const [view, setView] = useState<View>(params.get("view") === "unprinted" ? "unprinted" : "all");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(50);
  const [selected, setSelected] = useState<Piece[]>([]);
  const [printing, setPrinting] = useState(false);
  const [open, setOpen] = useState<Piece | null>(null);
  const [busy, setBusy] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);

  const q = new URLSearchParams({ page: String(page - 1), limit: String(size) });
  const term = useDebounce(search, 300).trim();
  if (term) q.set("search", term);
  if (productId) q.set("productId", productId);
  if (view === "unprinted") q.set("printed", "no");
  else if (view !== "all") q.set("status", view);
  const { data, isLoading, error, refetch } = useFetch<{ data: Piece[]; meta: { total: number; pageCount: number } }>(`/inventory/units?${q}`);
  const { data: settings } = useFetch<{ data: ApiSettings }>("/settings");
  const rows = data?.data || [];
  const print = useReactToPrint({ contentRef: sheet, documentTitle: "piece-labels", pageStyle: labelPageStyle(labelOptions(settings?.data)) });
  const isOn = (p: Piece) => selected.some((s) => s.id === p.id);
  const toggle = (p: Piece) => setSelected((all) => (isOn(p) ? all.filter((s) => s.id !== p.id) : [...all, p]));
  const reset = () => { setPage(1); setSelected([]); };

  const change = async (action: string, ids: string[], done: string) => {
    setBusy(true);
    try {
      await fetchClient("/inventory/units", { method: "PUT", data: { ids, action } });
      toast.success(done);
      setSelected([]); setPrinting(false); setOpen(null);
      await refetch();
    } catch (e: any) {
      toast.error(e?.message || "Could not update this piece");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageContainer title="Piece Barcodes" description="Every piece of the products that have a barcode for each piece. Scan one to see where it came from and where it went."
      action={<>
        <Button variant="outline" asChild><Link href="/purchases/barcodes">Product barcodes</Link></Button>
        <Button id="pieces-print" disabled={!selected.length} onClick={() => setPrinting(true)}><Printer className="mr-2 h-4 w-4" />Print {selected.length || ""} labels</Button>
      </>}>
      <div className="flex flex-wrap gap-2">
        <div className="relative w-full sm:w-80"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input id="pieces-search" autoFocus className="pl-9" placeholder="Scan a barcode, or type a product or bill number" value={search} onChange={(e) => { setSearch(e.target.value); reset(); }} /></div>
        <Select value={view} onValueChange={(v) => { if (v) { setView(v as View); reset(); } }}>
          <SelectTrigger id="pieces-view" className="w-48"><SelectValue>{VIEWS[view]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(VIEWS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
        </Select>
        {productId && <Button variant="ghost" asChild><Link href="/purchases/barcodes/pieces">Show all products</Link></Button>}
      </div>
      {error ? <p className="text-destructive">Could not load the pieces. Reload the page.</p> : (
        <div className="overflow-x-auto rounded-md border bg-card">
          <Table>
            <TableHeader><TableRow>
              <TableHead className="w-10"><input type="checkbox" aria-label="Select all on this page" checked={rows.length > 0 && rows.every(isOn)} onChange={(e) => setSelected(e.target.checked ? rows : [])} /></TableHead>
              <TableHead>Barcode</TableHead><TableHead>Product</TableHead><TableHead>Status</TableHead><TableHead>Branch</TableHead><TableHead>Bought on</TableHead><TableHead>Sold on</TableHead><TableHead>Label</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {rows.length === 0 ? <TableRow><TableCell colSpan={8} className="h-24 text-center text-muted-foreground">{isLoading ? "Loading…" : term || view !== "all" ? "No pieces match." : "No product has a barcode for each piece yet. Turn it on from a product's page, or choose it on a purchase line."}</TableCell></TableRow> : rows.map((p) => (
                <TableRow key={p.id} data-testid="piece-row">
                  <TableCell><input type="checkbox" aria-label={`Select ${p.barcode}`} checked={isOn(p)} onChange={() => toggle(p)} /></TableCell>
                  <TableCell><button type="button" className="font-mono font-medium text-primary hover:underline" onClick={() => setOpen(p)}>{p.barcode}</button></TableCell>
                  <TableCell><RecordLink href={`/products/${p.productId}`} className="hover:underline">{p.productName}</RecordLink><div className="text-xs text-muted-foreground">{p.sku}</div></TableCell>
                  <TableCell><Badge variant={p.status === "AVAILABLE" ? "default" : "secondary"}>{UNIT_STATUS[p.status as UnitStatus]}</Badge></TableCell>
                  <TableCell>{p.branchName || "—"}</TableCell>
                  <TableCell>{p.purchaseNumber || "—"}</TableCell>
                  <TableCell>{p.invoiceId ? <RecordLink href={`/orders/${p.invoiceId}`} className="text-primary hover:underline">{p.invoiceNumber}</RecordLink> : "—"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{p.printedAt ? "Printed" : "Not printed"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <StockPagination currentPage={page} totalPages={Math.max(1, data?.meta.pageCount || 1)} pageSize={size} totalItems={data?.meta.total || 0} onPageChange={setPage} onPageSizeChange={(s) => { setSize(s); setPage(1); }} />
        </div>
      )}

      <Dialog open={printing} onOpenChange={setPrinting}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader><DialogTitle>Print piece labels</DialogTitle><DialogDescription>{selected.length} labels. Change their size under Settings, Sales, Forms &amp; Printing.</DialogDescription></DialogHeader>
          <div className="max-h-[55vh] overflow-y-auto"><BarcodeLabels ref={sheet} settings={settings?.data} items={selected.map((p) => ({ id: p.id, code: p.barcode, name: p.productName, sellingPrice: p.sellingPrice, mrp: p.mrp }))} /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => print()}>Print</Button>
            <Button id="pieces-printed" disabled={busy} onClick={() => change("printed", selected.map((p) => p.id), "Marked as printed")}>Mark as printed</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle className="font-mono">{open?.barcode}</DialogTitle><DialogDescription>{open?.productName}. {open ? UNIT_STATUS[open.status as UnitStatus] : ""}{open?.branchName ? ` at ${open.branchName}` : ""}</DialogDescription></DialogHeader>
          <ol className="max-h-72 space-y-3 overflow-y-auto border-l pl-4" data-testid="piece-history">
            {[...(open?.history || [])].reverse().map((e, i) => <li key={i}><div className="font-medium">{e.note}</div><div className="text-xs text-muted-foreground">{UNIT_STATUS[e.status as UnitStatus]}, {when(e.at)}</div></li>)}
          </ol>
          <DialogFooter>
            {open?.status === "AVAILABLE" && <>
              <Button variant="outline" disabled={busy} onClick={() => change("damaged", [open.id], "Marked damaged and taken out of stock")}>Mark damaged</Button>
              <Button variant="outline" disabled={busy} onClick={() => change("lost", [open.id], "Marked lost and taken out of stock")}>Mark lost</Button>
            </>}
            {open && ["DAMAGED", "LOST", "REMOVED"].includes(open.status) && <Button disabled={busy} onClick={() => change("available", [open.id], "Back in stock")}>Put back in stock</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}

export default function PieceBarcodesPage() {
  return <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}><Suspense><Pieces /></Suspense></ProtectedRoute>;
}
