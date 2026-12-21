"use client";

import { useMemo, useRef, useState } from "react";
import { useReactToPrint } from "react-to-print";
import Link from "next/link";
import { toast } from "sonner";
import { Printer, CheckCircle, Download, Pencil, Search, BadgeCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { StockPagination } from "@/components/inventory/StockPagination";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { useAuth } from "@/lib/auth-context";
import { fetchClient } from "@/lib/api-client";
import { exportToCSV } from "@/lib/export";
import { formatCurrency } from "@/lib/utils";
import { BarcodeLabels, labelOptions, labelPageStyle } from "@/components/purchases/BarcodeLabels";
import { DateRangeFields, datesFor } from "@/components/accounts/DateRange";
import type { ApiVendor } from "@/services/vendor.service";
import type { ApiSettings } from "@/services/settings.service";

type BarcodeStatus = "PENDING_PRINT" | "PRINTED" | "CONFIRMED";

interface BarcodeRow {
  id: string;
  barcode: string;
  barcodeString: string;
  productName: string;
  sku: string;
  categoryId: string;
  category: string;
  brand: string;
  trayNo: string;
  /** When it was edited, confirmed, printed or added, whichever the list is about. */
  date: string | null;
  sellingPrice: number;
  mrp: number;
  stockQuantity: number;
  barcodePrintedAt: string | null;
  barcodeConfirmedAt: string | null;
  barcodeUpdatedAt: string | null;
  previousBarcode: string | null;
  createdAt: string | null;
  status: BarcodeStatus;
}

/** The stages, plus the list of changed numbers, which can be at any stage. */
type BarcodeTab = BarcodeStatus | "EDITED";

const TABS: { key: BarcodeTab; label: string; hint: string }[] = [
  { key: "PENDING_PRINT", label: "Pending Print", hint: "Products whose sticker has not been printed yet." },
  { key: "PRINTED", label: "Printed", hint: "Stickers printed; confirm once they are on the product." },
  { key: "CONFIRMED", label: "Confirmed", hint: "Sticker checked on the shelf. Reprint any time." },
  { key: "EDITED", label: "Edited", hint: "Products whose barcode number was changed. The old number is shown under the new one." },
];

const PRINT_BATCH_LIMIT = 100;
const SORTS: Record<string, string> = { newest: "Newest first", barcode: "By barcode", name: "By name", "price-asc": "Lowest price first", "price-desc": "Highest price first" };

/**
 * Barcode register, one barcode per product; pieces with their own barcode have their own page. The lifecycle is
 * pending print -> printed -> confirmed, with the number editable at any stage.
 */
export default function BarcodesDashboardPage() {
  const { user } = useAuth();
  const canEdit = user?.role === "ADMIN" || user?.role === "OPTOMETRIST";
  const [activeTab, setActiveTab] = useState<BarcodeTab>("PENDING_PRINT");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [vendorId, setVendorId] = useState("all");
  const [sort, setSort] = useState("newest");
  const [dates, setDates] = useState(() => datesFor("all"));
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editRow, setEditRow] = useState<BarcodeRow | null>(null);
  const [editValue, setEditValue] = useState("");
  const [busy, setBusy] = useState(false);

  const query = useMemo(() => {
    const q = new URLSearchParams({ status: activeTab });
    if (debouncedSearch.trim()) q.set("search", debouncedSearch.trim());
    if (categoryFilter !== "all") q.set("categoryId", categoryFilter);
    if (vendorId !== "all") q.set("vendorId", vendorId);
    if (sort !== "newest") q.set("sort", sort);
    if (dates.startDate) q.set("from", dates.startDate);
    if (dates.endDate) q.set("to", dates.endDate);
    return `/barcodes?${q.toString()}`;
  }, [activeTab, debouncedSearch, categoryFilter, vendorId, sort, dates]);
  const { data: vendorRes } = useFetch<{ data: ApiVendor[] }>("/vendors");
  const vendors = vendorRes?.data || [];
  /** "Confirm All" then means all in the list shown, not all in the shop. */
  const narrowed = !!(debouncedSearch.trim() || dates.startDate || dates.endDate) || categoryFilter !== "all" || vendorId !== "all";
  /** A filter changed, so what was ticked may no longer be in the list. */
  const filtered = () => { setSelectedIds([]); setCurrentPage(1); };
  const { data: response, isLoading, refetch } = useFetch<{ success: boolean; data: BarcodeRow[]; meta?: { counts: Record<BarcodeTab, number> } }>(query, { instant: true });
  const { data: catRes } = useFetch<{ success: boolean; data: { id: string; name: string }[] }>("/categories");
  const { data: settingsRes } = useFetch<{ data: ApiSettings }>("/settings");
  const label = labelOptions(settingsRes?.data);
  const sheetRef = useRef<HTMLDivElement>(null);
  const printSheet = useReactToPrint({
    contentRef: sheetRef,
    documentTitle: "barcode-labels",
    pageStyle: labelPageStyle(label),
  });
  const categories = catRes?.data || [];
  const barcodes = useMemo(() => response?.data || [], [response]);
  const counts = response?.meta?.counts;
  const totalPages = Math.max(1, Math.ceil(barcodes.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = barcodes.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selectedBarcodes = barcodes.filter((b) => selectedIds.includes(b.id));

  const switchTab = (tab: BarcodeTab) => { setActiveTab(tab); setSelectedIds([]); setCurrentPage(1); };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((i) => i !== id);
      if (prev.length >= PRINT_BATCH_LIMIT) { toast.error(`Select up to ${PRINT_BATCH_LIMIT} barcodes at once.`); return prev; }
      return [...prev, id];
    });
  };
  const toggleAll = () => {
    if (selectedIds.length > 0) return setSelectedIds([]);
    setSelectedIds(barcodes.slice(0, PRINT_BATCH_LIMIT).map((b) => b.id));
    if (barcodes.length > PRINT_BATCH_LIMIT) toast.info(`Selected the first ${PRINT_BATCH_LIMIT} barcodes.`);
  };

  const openPrint = (all = false) => {
    if (all) {
      setSelectedIds(barcodes.slice(0, PRINT_BATCH_LIMIT).map((b) => b.id));
      if (barcodes.length === 0) return toast.error("Nothing to print in this list");
    } else if (selectedIds.length === 0) return toast.error("Select at least one barcode to print");
    setShowPrintModal(true);
  };

  const markAsPrinted = async () => {
    try {
      await fetchClient("/barcodes/mark-printed", { data: { barcodeIds: selectedIds } });
      toast.success(`${selectedIds.length} barcode(s) marked as printed`);
      setShowPrintModal(false);
      setSelectedIds([]);
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || err.message || "Failed to mark as printed");
    }
  };

  const confirm = async (all: boolean) => {
    if (!all && selectedIds.length === 0) return toast.error("Select the barcodes you have checked on the shelf");
    setBusy(true);
    try {
      const res = await fetchClient<{ success: boolean; data: { confirmed: number } }>("/barcodes/confirm", { data: !all ? { barcodeIds: selectedIds } : narrowed ? { barcodeIds: barcodes.map((b) => b.id) } : { all: true } });
      toast.success(`${res.data.confirmed} barcode(s) confirmed`);
      setSelectedIds([]);
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || err.message || "Could not confirm");
    } finally {
      setBusy(false);
    }
  };

  const saveBarcode = async () => {
    if (!editRow) return;
    setBusy(true);
    try {
      await fetchClient("/barcodes/update", { data: { productId: editRow.id, barcode: editValue.trim() } });
      toast.success(`Barcode updated to ${editValue.trim()}; it is back in Pending Print`);
      setEditRow(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || err.message || "Could not update barcode");
    } finally {
      setBusy(false);
    }
  };

  const exportList = () => {
    const rows = (selectedIds.length ? selectedBarcodes : barcodes).map((b) => ({
      barcode: b.barcode, product: b.productName, sku: b.sku, category: b.category, brand: b.brand, trayNo: b.trayNo,
      mrp: (b.mrp || 0) / 100, sellingPrice: (b.sellingPrice || 0) / 100, stock: b.stockQuantity, status: b.status,
      printedAt: b.barcodePrintedAt ? new Date(b.barcodePrintedAt).toLocaleDateString("en-IN") : "",
      confirmedAt: b.barcodeConfirmedAt ? new Date(b.barcodeConfirmedAt).toLocaleDateString("en-IN") : "",
      previousBarcode: b.previousBarcode || "",
      editedAt: b.barcodeUpdatedAt ? new Date(b.barcodeUpdatedAt).toLocaleDateString("en-IN") : "",
    }));
    if (rows.length === 0) return toast.info("Nothing to export");
    exportToCSV(rows, [
      { header: "Barcode", key: "barcode" }, { header: "Product", key: "product" }, { header: "SKU", key: "sku" },
      { header: "Category", key: "category" }, { header: "Brand", key: "brand" }, { header: "Tray No", key: "trayNo" }, { header: "MRP", key: "mrp" },
      { header: "Selling Price", key: "sellingPrice" }, { header: "Stock", key: "stock" }, { header: "Status", key: "status" },
      { header: "Printed", key: "printedAt" }, { header: "Confirmed", key: "confirmedAt" }, { header: "Previous Barcode", key: "previousBarcode" }, { header: "Edited", key: "editedAt" },
    ], `barcodes_${activeTab.toLowerCase()}_${new Date().toISOString().slice(0, 10)}`);
  };

  const statusBadge = (s: BarcodeStatus) => (
    <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${s === "CONFIRMED" ? "bg-green-100 text-green-800" : s === "PRINTED" ? "bg-blue-100 text-blue-800" : "bg-yellow-100 text-yellow-800"}`}>
      {s === "PENDING_PRINT" ? "Pending print" : s === "PRINTED" ? "Printed" : "Confirmed"}
    </span>
  );

  return (
    <PageContainer title="Barcode Dashboard" description="Print, confirm and update product barcodes." action={<Button variant="outline" asChild><Link href="/purchases/barcodes/pieces">Piece barcodes</Link></Button>}>
      <div className="flex flex-col gap-3 lg:flex-row lg:justify-between lg:items-center mb-4">
        <div className="flex space-x-2 bg-muted p-1 rounded-md overflow-x-auto [scrollbar-width:none]">
          {TABS.map((t) => (
            <Button key={t.key} variant={activeTab === t.key ? "default" : "ghost"} size="sm" onClick={() => switchTab(t.key)} data-testid={`barcode-tab-${t.key.toLowerCase()}`} title={t.hint}>
              {t.label}{counts ? ` (${counts[t.key] ?? 0})` : ""}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "PENDING_PRINT" && (
            <>
              <Button onClick={() => openPrint(false)}><Printer className="mr-2 h-4 w-4" />Print Selected</Button>
              <Button variant="outline" onClick={() => openPrint(true)}><Printer className="mr-2 h-4 w-4" />Print All</Button>
            </>
          )}
          {activeTab === "PRINTED" && (
            <>
              <Button onClick={() => confirm(false)} disabled={busy}><BadgeCheck className="mr-2 h-4 w-4" />Confirm Selected</Button>
              <Button variant="outline" onClick={() => confirm(true)} disabled={busy || barcodes.length === 0}><BadgeCheck className="mr-2 h-4 w-4" />Confirm All</Button>
              <Button variant="outline" onClick={() => openPrint(false)}><Printer className="mr-2 h-4 w-4" />Reprint Selected</Button>
            </>
          )}
          {(activeTab === "CONFIRMED" || activeTab === "EDITED") && (
            <Button variant="outline" onClick={() => openPrint(false)}><Printer className="mr-2 h-4 w-4" />{activeTab === "EDITED" ? "Print Selected" : "Reprint Selected"}</Button>
          )}
          <Button variant="outline" onClick={exportList}><Download className="mr-2 h-4 w-4" />Export{selectedIds.length ? ` (${selectedIds.length})` : ""}</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="barcode-search" className="pl-8" placeholder="Barcode, product, SKU, brand, tray or purchase bill" value={search} onChange={(e) => { setSearch(e.target.value); filtered(); }} />
        </div>
        <Select value={categoryFilter} onValueChange={(v) => { setCategoryFilter(v || "all"); filtered(); }}>
          <SelectTrigger id="barcode-category" className="w-full sm:w-[180px]"><SelectValue>{categories.find((c) => String(c.id) === categoryFilter)?.name || "All categories"}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {categories.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={vendorId} onValueChange={(v) => { setVendorId(v || "all"); filtered(); }}>
          <SelectTrigger id="barcode-supplier" className="w-full sm:w-[180px]"><SelectValue>{vendors.find((v) => String(v.id) === vendorId)?.name || "All suppliers"}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All suppliers</SelectItem>
            {vendors.map((v) => <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => { setSort(v || "newest"); setCurrentPage(1); }}>
          <SelectTrigger id="barcode-sort" className="w-full sm:w-[180px]"><SelectValue>{SORTS[sort]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(SORTS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <DateRangeFields value={dates} onChange={(d) => { setDates(d); filtered(); }} allowAll />
      </div>

      <div className="border rounded-md shadow-sm overflow-x-auto">
        <table className="min-w-full divide-y divide-border">
          <thead className="bg-muted">
            <tr>
              <th className="px-4 py-3 text-left w-10">
                <input type="checkbox" className="rounded border-gray-300" checked={selectedIds.length === barcodes.length && barcodes.length > 0} onChange={toggleAll} aria-label="Select all" />
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Barcode</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Product</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Price</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Stock</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Date</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-background divide-y divide-border">
            {isLoading ? (
              <tr><td colSpan={8} className="p-4 text-center">Loading...</td></tr>
            ) : barcodes.length === 0 ? (
              <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">No barcodes in this list.</td></tr>
            ) : paginated.map((b) => (
              <tr key={b.id} className="hover:bg-muted/50 transition-colors" data-testid="barcode-row">
                <td className="px-4 py-3"><input type="checkbox" className="rounded border-gray-300" checked={selectedIds.includes(b.id)} onChange={() => toggleSelect(b.id)} aria-label={`Select ${b.barcode}`} /></td>
                <td className="px-4 py-3 whitespace-nowrap text-sm font-mono font-medium">
                  {b.barcode}
                  {b.previousBarcode && <div className="text-[11px] text-muted-foreground font-sans">was {b.previousBarcode}</div>}
                </td>
                <td className="px-4 py-3 text-sm"><div className="font-medium text-foreground">{b.productName}</div><div className="text-xs text-muted-foreground">{b.sku}{b.brand ? ` · ${b.brand}` : ""}{b.category ? ` · ${b.category}` : ""}{b.trayNo ? ` · Tray ${b.trayNo}` : ""}</div></td>
                <td className="px-4 py-3 text-sm text-right whitespace-nowrap">{formatCurrency(b.sellingPrice)}{b.mrp && b.mrp !== b.sellingPrice ? <div className="text-[11px] text-muted-foreground">MRP {formatCurrency(b.mrp)}</div> : null}</td>
                <td className={`px-4 py-3 text-sm text-right font-mono ${b.stockQuantity <= 0 ? "text-red-600" : ""}`}>{b.stockQuantity}</td>
                <td className="px-4 py-3 whitespace-nowrap">{statusBadge(b.status)}</td>
                <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                  {activeTab === "EDITED" && b.barcodeUpdatedAt ? `Edited ${new Date(b.barcodeUpdatedAt).toLocaleDateString("en-IN")}` : b.status === "CONFIRMED" && b.barcodeConfirmedAt ? `Confirmed ${new Date(b.barcodeConfirmedAt).toLocaleDateString("en-IN")}` : b.barcodePrintedAt ? `Printed ${new Date(b.barcodePrintedAt).toLocaleDateString("en-IN")}` : b.createdAt ? `Created ${new Date(b.createdAt).toLocaleDateString("en-IN")}` : "—"}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <Button variant="ghost" size="sm" className="h-7 px-2" title="Print this sticker" onClick={() => { setSelectedIds([b.id]); setShowPrintModal(true); }}><Printer className="h-3.5 w-3.5" /></Button>
                  {canEdit && (
                    <Button variant="ghost" size="sm" className="h-7 px-2" title="Update barcode number" onClick={() => { setEditRow(b); setEditValue(b.barcode); }} data-testid="barcode-edit"><Pencil className="h-3.5 w-3.5" /></Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <StockPagination
          currentPage={safePage}
          totalPages={totalPages}
          pageSize={pageSize}
          totalItems={barcodes.length}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
        />
      </div>

      <Dialog open={showPrintModal} onOpenChange={setShowPrintModal}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Print Barcode Stickers</DialogTitle>
            <DialogDescription>
              Preview of {selectedBarcodes.length} barcode(s). Labels are {label.widthMm} x {label.heightMm} mm; change this under Settings, Sales, Forms &amp; Printing. After printing, click &quot;Mark as Printed&quot; to move them to the Printed list.
            </DialogDescription>
          </DialogHeader>
          <BarcodeLabels ref={sheetRef} settings={settingsRes?.data} items={selectedBarcodes.map((b) => ({ id: b.id, code: b.barcodeString, name: b.productName, sellingPrice: b.sellingPrice, mrp: b.mrp }))} />
          <DialogFooter className="mt-4 print:hidden">
            <Button variant="outline" onClick={() => printSheet()}><Printer className="mr-2 h-4 w-4" /> Print</Button>
            {selectedBarcodes.some((b) => b.status === "PENDING_PRINT") && (
              <Button onClick={markAsPrinted}><CheckCircle className="mr-2 h-4 w-4" /> Mark as Printed</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editRow} onOpenChange={(o) => !o && setEditRow(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Update barcode number</DialogTitle>
            <DialogDescription>{editRow?.productName}: replace the store barcode with the maker&apos;s printed code or a corrected number. The product goes back to Pending Print.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="barcode-edit-value">New barcode</Label>
            <Input id="barcode-edit-value" value={editValue} onChange={(e) => setEditValue(e.target.value)} className="font-mono" autoFocus onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveBarcode(); } }} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditRow(null)} disabled={busy}>Cancel</Button>
            <Button id="barcode-edit-save" onClick={saveBarcode} disabled={busy || editValue.trim().length < 3 || editValue.trim() === editRow?.barcode}>{busy ? "Saving…" : "Save barcode"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
