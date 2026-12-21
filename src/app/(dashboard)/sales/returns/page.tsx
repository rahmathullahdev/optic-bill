"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/EmptyState";
import { StockPagination } from "@/components/inventory/StockPagination";
import { Undo2, Plus, Search, X } from "lucide-react";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/use-debounce";
import { fetchClient } from "@/lib/api-client";
import { NewReturnDialog, ReturnBill } from "@/components/returns/NewReturnDialog";
import { ReturnsTable, ReturnRow } from "@/components/returns/ReturnsTable";
import { REFUND_METHODS, ReturnableLine } from "@/lib/returns/lines";
import { formatCurrency } from "@/lib/utils";

interface InvoiceBill extends ReturnBill {
  invoiceNumber: string;
}

interface ListMeta {
  totalRecords: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
}

const CONFIRM_NOTES = [
  "The selected items go back into stock and can be sold again.",
  "If the bill still has a balance due, the return settles that balance first; only the excess is refunded.",
  "Invoice-level discounts, coupons and round-off are adjusted only when every item of the bill is returned.",
  "Loyalty points and coupons used on the bill are not reversed; adjust them manually if needed.",
];

function billFromInvoice(inv: any): InvoiceBill {
  return {
    id: String(inv.id),
    invoiceNumber: inv.invoiceNumber,
    title: inv.invoiceNumber || inv.id,
    subtitle: [inv.customerName || "Walk-in", inv.customerPhone, new Date(inv.createdAt || inv.date).toLocaleDateString()].filter(Boolean).join(" · "),
    amount: Number(inv.grandTotal) || 0,
  };
}

function SalesReturnsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [initialBill, setInitialBill] = useState<InvoiceBill | null>(null);
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const debouncedSearch = useDebounce(search, 300);

  const query = new URLSearchParams({ page: String(page), limit: String(pageSize) });
  if (debouncedSearch.trim()) query.set("search", debouncedSearch.trim());
  if (dateFrom) query.set("dateFrom", dateFrom);
  if (dateTo) query.set("dateTo", dateTo);
  const { data, isLoading, error, refetch } = useFetch<{ success: boolean; data: any[]; meta: ListMeta }>(`/sales-returns?${query.toString()}`, { instant: true });
  const returns = data?.data || [];
  const meta = data?.meta;
  const hasFilter = Boolean(search || dateFrom || dateTo);

  // ?invoice=<id> (from the order page / Sales History) opens the dialog on that bill.
  const invoiceParam = searchParams.get("invoice");
  useEffect(() => {
    if (!invoiceParam) return;
    let alive = true;
    fetchClient<{ success: boolean; data: any }>(`/invoices/${encodeURIComponent(invoiceParam)}`)
      .then((res) => {
        if (!alive || !res.data) return;
        setInitialBill(billFromInvoice(res.data));
        setOpen(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [invoiceParam]);

  const closeDialog = (next: boolean) => {
    setOpen(next);
    if (!next && invoiceParam) {
      setInitialBill(null);
      router.replace("/sales/returns");
    }
  };

  const rows: ReturnRow[] = returns.map((r: any) => {
    const value = Number(r.returnValue ?? r.refundAmount) || 0;
    const refund = Number(r.refundAmount) || 0;
    const adjusted = Number(r.adjustedAmount) || 0;
    const method = REFUND_METHODS.find((m) => m.value === r.refundMethod)?.label || r.refundMethod;
    return {
      id: r.id,
      returnNumber: r.returnNumber || "—",
      billLabel: r.invoiceNumber || r.invoiceId || "—",
      billHref: r.invoiceId ? `/orders/${encodeURIComponent(r.invoiceId)}` : undefined,
      billSub: r.invoiceDate ? `Order ${new Date(r.invoiceDate).toLocaleDateString("en-IN")}` : undefined,
      partyLabel: r.customerName || "Walk-in",
      partyHref: r.customerId ? `/customers/${encodeURIComponent(r.customerId)}` : undefined,
      partySub: r.customerPhone || undefined,
      date: r.createdAt,
      reason: r.reason,
      items: (Array.isArray(r.items) ? r.items : []).map((i: any) => ({ name: i.productName || i.productId, sku: i.sku, quantity: Number(i.quantity) || 0, amount: Number(i.amount) || 0 })),
      amount: value,
      amountSub: adjusted > 0 && refund > 0 ? `${formatCurrency(adjusted)} to balance · ${formatCurrency(refund)} refunded` : adjusted > 0 ? "Adjusted against balance" : undefined,
      extra: method,
      notes: r.notes,
    };
  });

  const loadBills = async (term: string): Promise<InvoiceBill[]> => {
    const res = await fetchClient<{ success: boolean; data: any[] }>(`/invoices?limit=20&status=all${term ? `&search=${encodeURIComponent(term)}` : ""}`);
    return (res.data || []).filter((inv: any) => inv.status !== "VOID" && inv.status !== "DRAFT").map(billFromInvoice);
  };

  // The server values the lines exactly as it will refund them (tax inclusive, less earlier returns).
  const loadLines = async (bill: InvoiceBill) => {
    const res = await fetchClient<{ success: boolean; data: { lines: ReturnableLine[] } }>(`/sales-returns/lines?invoiceId=${encodeURIComponent(bill.id)}`);
    return res.data?.lines || [];
  };

  return (
    <PageContainer
      title="Sales Returns"
      description="Take items back from a customer against an invoice. Stock is restored and the bill's balance or refund adjusted."
      action={
        <Button onClick={() => setOpen(true)} id="sales-return-new">
          <Plus className="mr-2 h-4 w-4" />
          New Return
        </Button>
      }
    >
      <div className="flex flex-col lg:flex-row lg:items-end gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search return no, invoice no, customer name or mobile"
            className="pl-8 w-full"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            data-testid="returns-search"
          />
          {search && (
            <Button variant="ghost" size="icon" className="absolute right-1 top-1 h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => { setSearch(""); setPage(1); }}>
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="returns-date-from" className="text-xs text-muted-foreground">Return date from</Label>
            <Input id="returns-date-from" type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="w-[150px]" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="returns-date-to" className="text-xs text-muted-foreground">to</Label>
            <Input id="returns-date-to" type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="w-[150px]" />
          </div>
          {hasFilter && (
            <Button variant="ghost" size="sm" onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); setPage(1); }} data-testid="returns-clear">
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
          <EmptyState title="No returns match" description="Try another return number, invoice number, name or mobile, or widen the dates." icon={Undo2} />
        ) : (
          <EmptyState title="No sales returns yet" description="Returns you record against invoices will be listed here." actionLabel="New Return" onAction={() => setOpen(true)} icon={Undo2} />
        )
      ) : (
        <ReturnsTable
          rows={rows}
          billHeader="Invoice"
          partyHeader="Customer"
          extraHeader="Refund"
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

      <NewReturnDialog<InvoiceBill>
        open={open}
        onOpenChange={closeDialog}
        idPrefix="sales-return"
        title="New sales return"
        description="Pick the invoice, tick the items coming back and how the customer is refunded."
        billLabel="Invoice"
        billPlaceholder="Search invoice number, customer name or phone"
        valueLabel="Sold at"
        initialBill={initialBill}
        loadBills={loadBills}
        loadLines={loadLines}
        confirmNotes={CONFIRM_NOTES}
        extraFields={(values, set) => (
          <div className="space-y-1.5">
            <Label>Refund by</Label>
            <Select value={values.refundMethod || "CASH"} onValueChange={(v) => v && set("refundMethod", v)}>
              <SelectTrigger id="sales-return-refund" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REFUND_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        submit={async (bill, items, extra, reason, notes) => {
          await fetchClient("/sales-returns", {
            method: "POST",
            data: { invoiceId: bill.id, items, reason, notes, refundMethod: extra.refundMethod || "CASH" },
          });
        }}
        onSaved={refetch}
      />
    </PageContainer>
  );
}

export default function SalesReturnsPage() {
  return (
    <Suspense fallback={<div className="text-muted-foreground text-sm py-8 text-center">Loading returns…</div>}>
      <SalesReturnsContent />
    </Suspense>
  );
}
