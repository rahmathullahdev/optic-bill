"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/EmptyState";
import { Undo2, Plus, Search, X, Download } from "lucide-react";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { fetchClient } from "@/lib/api-client";
import { exportToCSV } from "@/lib/export";
import { NewReturnDialog, ReturnBill } from "@/components/returns/NewReturnDialog";
import { ReturnsTable, ReturnRow, reasonLabel } from "@/components/returns/ReturnsTable";
import { StockPagination } from "@/components/inventory/StockPagination";
import { buildReturnableLines, purchaseItemsToLines } from "@/lib/returns/lines";
import { toast } from "sonner";

interface PurchaseBill extends ReturnBill {
  items: any[];
  taxRule?: string;
}

interface Meta { totalRecords: number; totalPages: number; currentPage: number; pageSize: number }

function PurchaseReturnsPageContent() {
  // Linked from stock history as ?search=<number>.
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debounced = useDebounce(search, 300);

  const query = useMemo(() => {
    const q = new URLSearchParams({ page: String(page), limit: String(pageSize) });
    if (debounced.trim()) q.set("search", debounced.trim());
    if (dateFrom) q.set("dateFrom", dateFrom);
    if (dateTo) q.set("dateTo", dateTo);
    return `/purchase-returns?${q.toString()}`;
  }, [debounced, dateFrom, dateTo, page, pageSize]);
  const { data, isLoading, error, refetch } = useFetch<{ success: boolean; data: any[]; meta?: Meta }>(query);
  const returns = data?.data || [];
  const meta = data?.meta;
  const hasFilter = !!(search || dateFrom || dateTo);

  const toRow = (r: any): ReturnRow => ({
    id: r.id,
    returnNumber: r.returnNumber || "—",
    billLabel: r.billNumber || r.purchaseOrderNumber || "—",
    billSub: r.purchaseOrderNumber && r.billNumber ? r.purchaseOrderNumber : undefined,
    partyLabel: r.vendorName || "—",
    partyHref: r.vendorId ? `/vendors/${encodeURIComponent(r.vendorId)}` : undefined,
    date: r.createdAt,
    reason: r.reason,
    items: (Array.isArray(r.items) ? r.items : []).map((i: any) => ({ name: i.productName || i.productId, quantity: Number(i.quantity) || 0, amount: (Number(i.amount) || 0) + (Number(i.taxAmount) || 0) })),
    amount: Number(r.returnAmount) || 0,
    extra: r.debitNoteNumber,
    notes: r.notes,
  });
  const rows: ReturnRow[] = returns.map(toRow);

  const handleExport = async () => {
    try {
      const q = new URLSearchParams();
      if (debounced.trim()) q.set("search", debounced.trim());
      if (dateFrom) q.set("dateFrom", dateFrom);
      if (dateTo) q.set("dateTo", dateTo);
      const res = await fetchClient<{ success: boolean; data: any[] }>(`/purchase-returns${q.toString() ? `?${q}` : ""}`);
      const all = res.data || [];
      if (all.length === 0) return toast.info("Nothing to export");
      exportToCSV(
        all.flatMap((r: any) =>
          (Array.isArray(r.items) && r.items.length ? r.items : [{}]).map((i: any) => ({
            returnNumber: r.returnNumber,
            bill: r.billNumber || r.purchaseOrderNumber || "",
            supplier: r.vendorName || "",
            product: i.productName || i.productId || "",
            quantity: Number(i.quantity) || 0,
            amount: ((Number(i.amount) || 0) / 100).toFixed(2),
            gst: ((Number(i.taxAmount) || 0) / 100).toFixed(2),
            returnTotal: ((Number(r.returnAmount) || 0) / 100).toFixed(2),
            reason: reasonLabel(r.reason),
            debitNote: r.debitNoteNumber || "",
            date: r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN") : "",
            notes: r.notes || "",
          }))
        ),
        [
          { header: "Return No", key: "returnNumber" },
          { header: "Purchase Bill", key: "bill" },
          { header: "Supplier", key: "supplier" },
          { header: "Product", key: "product" },
          { header: "Qty", key: "quantity" },
          { header: "Goods Value (INR)", key: "amount" },
          { header: "GST (INR)", key: "gst" },
          { header: "Return Total (INR)", key: "returnTotal" },
          { header: "Reason", key: "reason" },
          { header: "Debit Note", key: "debitNote" },
          { header: "Return Date", key: "date" },
          { header: "Notes", key: "notes" },
        ],
        `purchase_returns_${new Date().toISOString().split("T")[0]}`
      );
      toast.success("Purchase returns exported");
    } catch (e: any) {
      toast.error(e?.message || "Export failed");
    }
  };

  const loadBills = async (term: string): Promise<PurchaseBill[]> => {
    const res = await fetchClient<{ success: boolean; data: any[] }>(`/purchases?status=COMPLETED${term ? `&search=${encodeURIComponent(term)}` : ""}`);
    return (res.data || []).slice(0, 30).map((p: any) => ({
      id: String(p.id),
      items: p.items || [],
      taxRule: p.taxRule,
      title: p.billNumber ? `${p.billNumber} (${p.purchaseOrderNumber || ""})` : p.purchaseOrderNumber || p.id,
      subtitle: [p.vendorName, new Date(p.purchaseDate || p.createdAt).toLocaleDateString()].filter(Boolean).join(" · "),
      amount: Number(p.netAmount ?? p.totalAmount) || 0,
    }));
  };

  const loadLines = async (bill: PurchaseBill) => {
    const prior = await fetchClient<{ success: boolean; data: any[] }>(`/purchase-returns?purchaseId=${encodeURIComponent(bill.id)}`);
    return buildReturnableLines(purchaseItemsToLines(bill.items, bill.taxRule as any), prior.data || []);
  };

  return (
    <PageContainer
      title="Purchase Returns"
      description="Send goods back to a supplier against a purchase bill. Stock, the supplier balance and the GST you claimed all come down."
      action={
        <>
          <Button variant="outline" onClick={handleExport} id="purchase-return-export">
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>
          <Button onClick={() => setOpen(true)} id="purchase-return-new">
            <Plus className="mr-2 h-4 w-4" />
            New Return
          </Button>
        </>
      }
    >
      <div className="flex flex-col lg:flex-row lg:items-end gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search return no, bill no, supplier, product or debit note"
            className="pl-8 w-full"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            data-testid="purchase-returns-search"
          />
          {search && (
            <Button variant="ghost" size="icon" className="absolute right-1 top-1 h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => { setSearch(""); setPage(1); }}>
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="purchase-returns-date-from" className="text-xs text-muted-foreground">Return date from</Label>
            <Input id="purchase-returns-date-from" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="w-[150px]" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="purchase-returns-date-to" className="text-xs text-muted-foreground">to</Label>
            <Input id="purchase-returns-date-to" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="w-[150px]" />
          </div>
          {hasFilter && (
            <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); setPage(1); }} data-testid="purchase-returns-clear">
              <X className="mr-1 h-4 w-4" /> Clear
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="text-muted-foreground text-sm py-8 text-center">Loading returns…</div>
      ) : error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20">Failed to load returns.</div>
      ) : rows.length === 0 ? (
        hasFilter ? (
          <EmptyState title="No returns match" description="Try another return number, bill, supplier or product, or widen the dates." icon={Undo2} />
        ) : (
          <EmptyState title="No purchase returns yet" description="Goods returned to suppliers will be listed here." actionLabel="New Return" onAction={() => setOpen(true)} icon={Undo2} />
        )
      ) : (
        <ReturnsTable
          rows={rows}
          billHeader="Purchase Bill"
          partyHeader="Supplier"
          extraHeader="Debit Note"
          footer={
            meta && (
              <StockPagination
                currentPage={meta.currentPage}
                totalPages={meta.totalPages}
                pageSize={meta.pageSize}
                totalItems={meta.totalRecords}
                onPageChange={setPage}
                onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
              />
            )
          }
        />
      )}

      <NewReturnDialog<PurchaseBill>
        open={open}
        onOpenChange={setOpen}
        idPrefix="purchase-return"
        title="New purchase return"
        description="Pick the supplier bill and tick the items being sent back."
        billLabel="Purchase bill"
        billPlaceholder="Search bill number, PO number or supplier"
        valueLabel="Bought at"
        loadBills={loadBills}
        loadLines={loadLines}
        extraFields={(values, set) => (
          <div className="space-y-1.5">
            <Label htmlFor="purchase-return-debit">Debit note no. (optional)</Label>
            <Input id="purchase-return-debit" value={values.debitNoteNumber || ""} onChange={(e) => set("debitNoteNumber", e.target.value)} placeholder="Supplier's debit / credit note" />
          </div>
        )}
        submit={async (bill, items, extra, reason, notes) => {
          await fetchClient("/purchase-returns", {
            method: "POST",
            data: { purchaseId: bill.id, items, reason, notes, debitNoteNumber: extra.debitNoteNumber || "" },
          });
        }}
        onSaved={refetch}
      />
    </PageContainer>
  );
}

export default function PurchaseReturnsPage() {
  return (
    <Suspense fallback={<div className="text-muted-foreground text-sm py-8 text-center">Loading…</div>}>
      <PurchaseReturnsPageContent />
    </Suspense>
  );
}
