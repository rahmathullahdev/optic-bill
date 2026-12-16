"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Download, Grid3X3, Pencil, Search, X } from "lucide-react";
import { EmptyState } from "@/components/shared/EmptyState";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { LensGridModal } from "@/components/purchases/LensGridModal";
import { StockPagination } from "@/components/inventory/StockPagination";
import { exportToCSV } from "@/lib/export";
import { formatCurrency } from "@/lib/utils";
import { purchaseTotals, itemTotals, PurchaseTaxRule } from "@/lib/purchases/totals";
import { toast } from "sonner";

type ViewMode = "bill" | "product" | "item";

const STATUS_STYLE: Record<string, string> = {
  COMPLETED: "bg-green-500/10 text-green-700 border-green-500/30",
  PENDING_CONFIRMATION: "bg-yellow-500/10 text-yellow-700 border-yellow-500/30",
  DRAFT: "bg-muted text-muted-foreground border-border",
  CANCELLED: "bg-destructive/10 text-destructive border-destructive/20",
};

const money = (paise: number) => formatCurrency(Math.round(paise || 0));
const dateOf = (p: any) => new Date(p.purchaseDate || p.createdAt);

/** Totals for a bill: stored by the API for new bills, recomputed from lines for older ones. */
function billTotals(p: any) {
  const items: any[] = Array.isArray(p.items) ? p.items : [];
  const quantity = items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  if (p.taxableTotal !== undefined && p.netAmount !== undefined) {
    return {
      quantity,
      taxable: Number(p.taxableTotal) || 0,
      discount: (Number(p.discountTotal) || 0) + (Number(p.additionalDiscount) || 0),
      tax: Number(p.taxTotal) || 0,
      net: Number(p.netAmount) || 0,
    };
  }
  const t = purchaseTotals(items, { taxRule: p.taxRule as PurchaseTaxRule, additionalDiscount: p.additionalDiscount, otherCost: p.otherCost });
  return { quantity, taxable: t.taxableTotal, discount: t.discountTotal + t.additionalDiscount, tax: t.taxTotal, net: Number(p.netAmount ?? p.totalAmount ?? t.netAmount) || 0 };
}

function PurchasesHistoryPageContent() {
  // Linked from stock history as ?search=<number>.
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [productType, setProductType] = useState("");
  const [status, setStatus] = useState("");
  const [view, setView] = useState<ViewMode>("bill");
  const debouncedSearch = useDebounce(search, 300);

  const query = useMemo(() => {
    const q = new URLSearchParams();
    if (debouncedSearch.trim()) q.set("search", debouncedSearch.trim());
    if (dateFrom) q.set("dateFrom", dateFrom);
    if (dateTo) q.set("dateTo", dateTo);
    if (productType) q.set("productType", productType);
    if (status) q.set("status", status);
    const s = q.toString();
    return `/purchases${s ? `?${s}` : ""}`;
  }, [debouncedSearch, dateFrom, dateTo, productType, status]);

  const { data: response, isLoading, error, refetch } = useFetch<{ success: boolean; data: any[] }>(query);
  const { data: vendorsRes } = useFetch<{ success: boolean; data: any[] }>("/vendors");
  const { data: categoriesRes } = useFetch<{ success: boolean; data: any[] }>("/categories");
  const vendors = vendorsRes?.data || [];
  const categories = categoriesRes?.data || [];
  const vendorNameMap = Object.fromEntries(vendors.map((v: any) => [String(v.id), v.name || v.companyName || String(v.id)]));
  const supplierOf = (p: any) =>
    p.vendorName || p.supplierName || vendorNameMap[String(p.vendorId || p.supplierId || "")] || (p.supplierId ? `Supplier #${p.supplierId}` : "—");

  const purchases = useMemo(
    () => [...(response?.data || [])].sort((a, b) => dateOf(b).getTime() - dateOf(a).getTime()),
    [response]
  );
  const hasFilter = !!(search || dateFrom || dateTo || productType || status);

  const [lensGridPurchaseId, setLensGridPurchaseId] = useState<string | number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Item-wise: one row per bill line. Product-wise: lines grouped by product.
  const itemRows = useMemo(
    () =>
      purchases.flatMap((p: any) =>
        (Array.isArray(p.items) ? p.items : []).map((it: any, idx: number) => {
          const t = itemTotals(it, p.taxRule as PurchaseTaxRule);
          return {
            key: `${p.id}-${idx}`,
            purchase: p,
            productId: String(it.productId || ""),
            productName: it.productName || it.description || it.productId || "—",
            description: it.description || "",
            quantity: Number(it.quantity) || 0,
            unitCost: Number(it.unitCost) || 0,
            discountPercent: Number(it.discountPercent) || 0,
            gstPercent: Number(it.gstPercent) || 0,
            ...t,
          };
        })
      ),
    [purchases]
  );
  const productRows = useMemo(() => {
    const map = new Map<string, { productId: string; productName: string; bills: Set<string>; quantity: number; taxable: number; tax: number; total: number; lastDate: Date }>();
    for (const r of itemRows) {
      const key = r.productId || r.productName;
      const cur = map.get(key) || { productId: r.productId, productName: r.productName, bills: new Set<string>(), quantity: 0, taxable: 0, tax: 0, total: 0, lastDate: new Date(0) };
      cur.bills.add(String(r.purchase.id));
      cur.quantity += r.quantity;
      cur.taxable += r.taxable;
      cur.tax += r.tax;
      cur.total += r.total;
      const d = dateOf(r.purchase);
      if (d > cur.lastDate) cur.lastDate = d;
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [itemRows]);

  const rowCount = view === "bill" ? purchases.length : view === "product" ? productRows.length : itemRows.length;
  const totalPages = Math.max(1, Math.ceil(rowCount / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const slice = <T,>(rows: T[]) => rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const grand = useMemo(() => {
    const t = purchases.map(billTotals);
    return {
      quantity: t.reduce((s, x) => s + x.quantity, 0),
      taxable: t.reduce((s, x) => s + x.taxable, 0),
      discount: t.reduce((s, x) => s + x.discount, 0),
      tax: t.reduce((s, x) => s + x.tax, 0),
      net: t.reduce((s, x) => s + x.net, 0),
    };
  }, [purchases]);

  const handleExport = () => {
    if (rowCount === 0) return toast.info("Nothing to export");
    const stamp = new Date().toISOString().split("T")[0];
    if (view === "bill") {
      exportToCSV(
        purchases.map((p: any) => {
          const t = billTotals(p);
          return {
            billNumber: p.billNumber || p.purchaseOrderNumber || "Draft",
            challan: p.challanNumber || "",
            supplier: supplierOf(p),
            date: dateOf(p).toLocaleDateString("en-IN"),
            status: p.status || "COMPLETED",
            quantity: t.quantity,
            taxable: (t.taxable / 100).toFixed(2),
            discount: (t.discount / 100).toFixed(2),
            gst: (t.tax / 100).toFixed(2),
            net: (t.net / 100).toFixed(2),
          };
        }),
        [
          { header: "Bill No", key: "billNumber" },
          { header: "Challan No", key: "challan" },
          { header: "Supplier", key: "supplier" },
          { header: "Date", key: "date" },
          { header: "Status", key: "status" },
          { header: "Qty", key: "quantity" },
          { header: "Taxable (INR)", key: "taxable" },
          { header: "Discount (INR)", key: "discount" },
          { header: "GST (INR)", key: "gst" },
          { header: "Total (INR)", key: "net" },
        ],
        `purchases_bills_${stamp}`
      );
    } else if (view === "product") {
      exportToCSV(
        productRows.map((r) => ({ product: r.productName, bills: r.bills.size, quantity: r.quantity, avgCost: r.quantity ? (r.taxable / r.quantity / 100).toFixed(2) : "", gst: (r.tax / 100).toFixed(2), total: (r.total / 100).toFixed(2), lastDate: r.lastDate.toLocaleDateString("en-IN") })),
        [
          { header: "Product", key: "product" },
          { header: "Bills", key: "bills" },
          { header: "Qty", key: "quantity" },
          { header: "Avg Cost (INR)", key: "avgCost" },
          { header: "GST (INR)", key: "gst" },
          { header: "Total (INR)", key: "total" },
          { header: "Last Purchased", key: "lastDate" },
        ],
        `purchases_products_${stamp}`
      );
    } else {
      exportToCSV(
        itemRows.map((r) => ({ billNumber: r.purchase.billNumber || r.purchase.purchaseOrderNumber || "Draft", supplier: supplierOf(r.purchase), date: dateOf(r.purchase).toLocaleDateString("en-IN"), product: r.productName, description: r.description, quantity: r.quantity, unitCost: (r.unitCost / 100).toFixed(2), discountPercent: r.discountPercent, gstPercent: r.gstPercent, total: (r.total / 100).toFixed(2) })),
        [
          { header: "Bill No", key: "billNumber" },
          { header: "Supplier", key: "supplier" },
          { header: "Date", key: "date" },
          { header: "Product", key: "product" },
          { header: "Description", key: "description" },
          { header: "Qty", key: "quantity" },
          { header: "Unit Cost (INR)", key: "unitCost" },
          { header: "Disc %", key: "discountPercent" },
          { header: "GST %", key: "gstPercent" },
          { header: "Total (INR)", key: "total" },
        ],
        `purchases_items_${stamp}`
      );
    }
    toast.success("Exported");
  };

  const clearFilters = () => { setSearch(""); setDateFrom(""); setDateTo(""); setProductType(""); setStatus(""); setCurrentPage(1); };
  const th = "px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider";
  const thr = `${th} text-right`;

  return (
    <PageContainer
      title="Purchase Bills"
      description={`Manage incoming stock, challans, and invoices (${purchases.length} record${purchases.length === 1 ? "" : "s"}).`}
      action={
        <>
          <Button variant="outline" onClick={handleExport} id="purchases-export">
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>
          <Button asChild>
            <Link href="/purchases/new">
              <Plus className="mr-2 h-4 w-4" />
              New Purchase
            </Link>
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 mb-4">
        <div className="flex flex-col lg:flex-row lg:items-end gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search bill no, challan no, supplier, product name, description or HSN"
              className="pl-8 w-full"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
              data-testid="purchases-search"
            />
            {search && (
              <Button variant="ghost" size="icon" className="absolute right-1 top-1 h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => setSearch("")}>
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="purchases-date-from" className="text-xs text-muted-foreground">Bill date from</Label>
              <Input id="purchases-date-from" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setCurrentPage(1); }} className="w-[150px]" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="purchases-date-to" className="text-xs text-muted-foreground">to</Label>
              <Input id="purchases-date-to" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setCurrentPage(1); }} className="w-[150px]" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Product type</Label>
              <Select value={productType || "all"} onValueChange={(v) => { setProductType(!v || v === "all" ? "" : v); setCurrentPage(1); }}>
                <SelectTrigger id="purchases-product-type" className="w-[160px]"><SelectValue placeholder="All products" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All products</SelectItem>
                  {categories.map((c: any) => (
                    <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Status</Label>
              <Select value={status || "all"} onValueChange={(v) => { setStatus(!v || v === "all" ? "" : v); setCurrentPage(1); }}>
                <SelectTrigger id="purchases-status" className="w-[140px]"><SelectValue placeholder="All" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="COMPLETED">Completed</SelectItem>
                  <SelectItem value="DRAFT">Draft</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {hasFilter && (
              <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="purchases-clear">
                <X className="mr-1 h-4 w-4" /> Clear
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">View:</span>
          {([["bill", "Bill-wise"], ["product", "Product-wise"], ["item", "Item-wise"]] as [ViewMode, string][]).map(([v, label]) => (
            <Button key={v} size="sm" variant={view === v ? "default" : "outline"} onClick={() => { setView(v); setCurrentPage(1); }} data-testid={`purchases-view-${v}`}>
              {label}
            </Button>
          ))}
          <span className="ml-auto text-xs text-muted-foreground" data-testid="purchases-summary">
            {purchases.length} bill(s) · {grand.quantity} unit(s) · GST {money(grand.tax)} · Total {money(grand.net)}
          </span>
        </div>
      </div>

      {isLoading ? (
        <div className="text-muted-foreground text-sm py-8 text-center">Loading purchases…</div>
      ) : error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20">Failed to load purchases.</div>
      ) : purchases.length === 0 ? (
        hasFilter ? (
          <EmptyState title="No purchases match" description="Try another bill number, supplier or product, or widen the dates." icon={Search} />
        ) : (
          <EmptyState title="No Purchases Found" description="You haven't recorded any purchases yet." actionLabel="Create Purchase" actionHref="/purchases/new" icon={Plus} />
        )
      ) : (
        <div className="rounded-xl border border-border overflow-x-auto shadow-sm">
          {view === "bill" && (
            <table className="min-w-full divide-y divide-border" data-testid="purchases-table-bill">
              <thead className="bg-muted/50">
                <tr>
                  <th className={th}>Bill No</th>
                  <th className={th}>Supplier</th>
                  <th className={th}>Date</th>
                  <th className={th}>Status</th>
                  <th className={thr}>Qty</th>
                  <th className={thr}>Taxable</th>
                  <th className={thr}>Discount</th>
                  <th className={thr}>GST</th>
                  <th className={thr}>Total</th>
                  <th className={thr}>Actions</th>
                </tr>
              </thead>
              <tbody className="bg-card divide-y divide-border">
                {slice(purchases).map((purchase: any) => {
                  const t = billTotals(purchase);
                  const isDraft = String(purchase.status || "").toUpperCase() === "DRAFT";
                  return (
                    <tr key={purchase.id} className="hover:bg-muted/30 transition-colors" data-testid="purchase-row">
                      <td className="px-4 py-3 text-sm font-medium font-mono">
                        {purchase.billNumber || purchase.purchaseOrderNumber || <span className="text-muted-foreground italic">Draft</span>}
                        {purchase.challanNumber && <div className="text-[11px] font-sans font-normal text-muted-foreground">Challan {purchase.challanNumber}</div>}
                        {purchase.billNumber && purchase.purchaseOrderNumber && <div className="text-[11px] font-sans font-normal text-muted-foreground">{purchase.purchaseOrderNumber}</div>}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{supplierOf(purchase)}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{dateOf(purchase).toLocaleDateString("en-IN")}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[purchase.status] || "bg-muted text-muted-foreground border-border"}`}>
                          {purchase.status || "COMPLETED"}
                        </span>
                        {Array.isArray(purchase.editHistory) && purchase.editHistory.length > 0 && (
                          <div className="text-[11px] text-muted-foreground mt-0.5">Edited {purchase.editHistory.length}×</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-right font-mono">{t.quantity}</td>
                      <td className="px-4 py-3 text-sm text-right font-mono">{money(t.taxable)}</td>
                      <td className="px-4 py-3 text-sm text-right font-mono">{t.discount ? money(t.discount) : "—"}</td>
                      <td className="px-4 py-3 text-sm text-right font-mono">{t.tax ? money(t.tax) : "—"}</td>
                      <td className="px-4 py-3 text-sm text-right font-mono font-semibold">{money(t.net)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        {isDraft ? (
                          <Button variant="secondary" size="sm" className="text-xs gap-1.5" asChild>
                            <Link href={`/purchases/new?draft=${encodeURIComponent(String(purchase.id))}`}>
                              <Pencil className="h-3.5 w-3.5" />
                              Resume
                            </Link>
                          </Button>
                        ) : (
                          <Button variant="outline" size="sm" className="text-xs gap-1.5" asChild>
                            <Link href={`/purchases/new?edit=${encodeURIComponent(String(purchase.id))}`} data-testid="purchase-edit">
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Link>
                          </Button>
                        )}
                        <Button variant="outline" size="sm" className="text-xs gap-1.5" onClick={() => setLensGridPurchaseId(purchase.id)} title="Open Lens Power Grid to bulk-add Rx lenses">
                          <Grid3X3 className="h-3.5 w-3.5" />
                          Lens Grid
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {view === "product" && (
            <table className="min-w-full divide-y divide-border" data-testid="purchases-table-product">
              <thead className="bg-muted/50">
                <tr>
                  <th className={th}>Product</th>
                  <th className={thr}>Bills</th>
                  <th className={thr}>Qty</th>
                  <th className={thr}>Avg cost</th>
                  <th className={thr}>Taxable</th>
                  <th className={thr}>GST</th>
                  <th className={thr}>Total</th>
                  <th className={th}>Last purchased</th>
                </tr>
              </thead>
              <tbody className="bg-card divide-y divide-border">
                {slice(productRows).map((r) => (
                  <tr key={r.productId || r.productName} className="hover:bg-muted/30">
                    <td className="px-4 py-3 text-sm font-medium">
                      {r.productId ? <Link href={`/products/${encodeURIComponent(r.productId)}`} className="hover:underline">{r.productName}</Link> : r.productName}
                    </td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{r.bills.size}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{r.quantity}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{r.quantity ? money(r.taxable / r.quantity) : "—"}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{money(r.taxable)}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{r.tax ? money(r.tax) : "—"}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono font-semibold">{money(r.total)}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{r.lastDate.toLocaleDateString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {view === "item" && (
            <table className="min-w-full divide-y divide-border" data-testid="purchases-table-item">
              <thead className="bg-muted/50">
                <tr>
                  <th className={th}>Bill</th>
                  <th className={th}>Supplier</th>
                  <th className={th}>Date</th>
                  <th className={th}>Product</th>
                  <th className={thr}>Qty</th>
                  <th className={thr}>Unit cost</th>
                  <th className={thr}>Disc %</th>
                  <th className={thr}>GST %</th>
                  <th className={thr}>Total</th>
                </tr>
              </thead>
              <tbody className="bg-card divide-y divide-border">
                {slice(itemRows).map((r) => (
                  <tr key={r.key} className="hover:bg-muted/30">
                    <td className="px-4 py-3 text-sm font-mono">{r.purchase.billNumber || r.purchase.purchaseOrderNumber || "Draft"}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{supplierOf(r.purchase)}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{dateOf(r.purchase).toLocaleDateString("en-IN")}</td>
                    <td className="px-4 py-3 text-sm">
                      <div className="font-medium">{r.productName}</div>
                      {r.description && r.description !== r.productName && <div className="text-xs text-muted-foreground">{r.description}</div>}
                    </td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{r.quantity}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{money(r.unitCost)}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{r.discountPercent || "—"}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono">{r.gstPercent || "—"}</td>
                    <td className="px-4 py-3 text-sm text-right font-mono font-semibold">{money(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <StockPagination
            currentPage={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={rowCount}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
          />
        </div>
      )}

      {lensGridPurchaseId !== null && (
        <LensGridModal purchaseId={lensGridPurchaseId} isOpen={true} onClose={() => setLensGridPurchaseId(null)} onSuccess={() => refetch()} />
      )}
    </PageContainer>
  );
}

export default function PurchasesHistoryPage() {
  return (
    <Suspense fallback={<div className="text-muted-foreground text-sm py-8 text-center">Loading…</div>}>
      <PurchasesHistoryPageContent />
    </Suspense>
  );
}
