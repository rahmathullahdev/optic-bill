"use client";

import { Suspense, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useReactToPrint } from "react-to-print";
import { toast } from "sonner";
import { Download, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageContainer } from "@/components/layout/PageContainer";
import { ExpenseDialog } from "@/components/expenses/ExpenseDialog";
import { StockPagination } from "@/components/inventory/StockPagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { fetchClient } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { EXPENSE_TYPES, type Expense } from "@/lib/expenses";
import { exportToXLSX } from "@/lib/export";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { formatCurrency } from "@/lib/utils";
import type { ApiSettings } from "@/services/settings.service";

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN") : "");
const STATUS_LABELS: Record<string, string> = { all: "Paid and pending", PAID: "Paid", PENDING: "Pending" };
const TYPE_LABELS: Record<string, string> = { all: "All types", ...EXPENSE_TYPES };

function Expenses() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [receipt, setReceipt] = useState<Expense | null>(null);
  const receiptRef = useRef<HTMLDivElement>(null);

  const query = new URLSearchParams({ search: useDebounce(search, 300), type, status, from, to });
  const { data: res, isLoading, error, refetch } = useFetch<{ data: Expense[]; meta: { total: number; paid: number; pending: number; gst: number } }>(`/expenses?${query}`, { instant: true });
  const { data: vendorRes } = useFetch<{ data: any[] }>("/vendors");
  const { data: settingsRes } = useFetch<{ data: ApiSettings }>("/settings");
  const print = useReactToPrint({ contentRef: receiptRef, documentTitle: receipt?.voucherNumber || "expense" });

  const rows = res?.data || [];
  const meta = res?.meta;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const shown = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const filter = (set: (v: string) => void) => (v: string | null) => { set(v || ""); setPage(1); };

  const remove = async (e: Expense) => {
    if (!window.confirm(`Delete ${e.voucherNumber} (${e.purpose}, ${formatCurrency(e.totalAmount)})?`)) return;
    try {
      await fetchClient(`/expenses/${e.id}`, { method: "DELETE" });
      toast.success(`${e.voucherNumber} deleted`);
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not delete the expense");
    }
  };

  const exportExcel = () => exportToXLSX(
    rows.map((e) => ({ ...e, date: day(e.expenseDate), kind: EXPENSE_TYPES[e.type], base: e.amount / 100, gst: e.taxAmount / 100, total: e.totalAmount / 100, paidBy: e.status === "PAID" ? paymentMethodLabel(e.method) : "", paidOn: day(e.paidAt) })),
    [["Voucher No", "voucherNumber"], ["Date", "date"], ["Type", "kind"], ["Purpose", "purpose"], ["Supplier", "vendorName"], ["Bill No", "billNumber"], ["Amount", "base"], ["GST %", "gstPercent"], ["GST", "gst"], ["Total", "total"], ["Status", "status"], ["Paid By", "paidBy"], ["Paid On", "paidOn"], ["Reference", "referenceNumber"], ["Remark", "remark"]].map(([header, key]) => ({ header, key })),
    `expenses_${new Date().toLocaleDateString("en-CA")}`,
  );

  return (
    <PageContainer title="Expenses" description="Money spent running the shop: petty cash and supplier bills that are not stock."
      action={<>
        <Button variant="outline" onClick={exportExcel} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Export to Excel</Button>
        <Button id="expense-new" onClick={() => setEditing("new")}><Plus className="mr-2 h-4 w-4" />New Expense</Button>
      </>}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {([["Total", meta?.total], ["Paid", meta?.paid], ["Pending", meta?.pending], ["GST in these", meta?.gst]] as const).map(([label, value]) => (
          <div key={label} className="rounded-lg border bg-card p-4"><div className="text-sm text-muted-foreground">{label}</div><div className="text-xl font-semibold">{formatCurrency(value || 0)}</div></div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="expense-search" className="pl-8" placeholder="Voucher, purpose, supplier or bill no" value={search} onChange={(e) => filter(setSearch)(e.target.value)} />
        </div>
        <Select value={type} onValueChange={filter(setType)}>
          <SelectTrigger className="w-40"><SelectValue>{TYPE_LABELS[type]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(TYPE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={status} onValueChange={filter(setStatus)}>
          <SelectTrigger className="w-44"><SelectValue>{STATUS_LABELS[status]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(STATUS_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <Input type="date" aria-label="From date" className="w-40" value={from} onChange={(e) => filter(setFrom)(e.target.value)} />
        <span className="text-sm text-muted-foreground">to</span>
        <Input type="date" aria-label="To date" className="w-40" value={to} onChange={(e) => filter(setTo)(e.target.value)} />
      </div>

      <div className="rounded-md border bg-card overflow-x-auto">
        <Table>
          <TableHeader><TableRow>
            <TableHead>Voucher / Date</TableHead><TableHead>Purpose</TableHead><TableHead>Supplier / Bill</TableHead>
            <TableHead className="text-right">Amount</TableHead><TableHead className="text-right">GST</TableHead><TableHead className="text-right">Total</TableHead>
            <TableHead>Payment</TableHead><TableHead className="text-right">Actions</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {isLoading || error || !shown.length ? (
              <TableRow><TableCell colSpan={8} className="h-24 text-center text-muted-foreground">{error ? "Could not load expenses. Reload the page to try again." : isLoading ? "Loading expenses…" : "No expenses found."}</TableCell></TableRow>
            ) : shown.map((e) => (
              <TableRow key={e.id} data-testid="expense-row">
                <TableCell><div className="font-medium">{e.voucherNumber}</div><div className="text-xs text-muted-foreground">{day(e.expenseDate)}</div></TableCell>
                <TableCell><div>{e.purpose}</div><div className="text-xs text-muted-foreground">{EXPENSE_TYPES[e.type]}{e.remark ? ` · ${e.remark}` : ""}</div></TableCell>
                <TableCell>{e.vendorName || "—"}{e.billNumber && <div className="text-xs text-muted-foreground">{e.billNumber}</div>}</TableCell>
                <TableCell className="text-right">{formatCurrency(e.amount)}</TableCell>
                <TableCell className="text-right">{e.taxAmount ? <>{formatCurrency(e.taxAmount)}<div className="text-xs text-muted-foreground">{e.gstPercent}%</div></> : "—"}</TableCell>
                <TableCell className="text-right font-medium">{formatCurrency(e.totalAmount)}</TableCell>
                <TableCell>{e.status === "PAID" ? <><div>{paymentMethodLabel(e.method)}</div><div className="text-xs text-muted-foreground">{day(e.paidAt)}{e.referenceNumber ? ` · ${e.referenceNumber}` : ""}</div></> : <Badge variant="outline" className="text-amber-700 border-amber-300">Pending</Badge>}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon" className="h-8 w-8" title="Print receipt" onClick={() => { setReceipt(e); setTimeout(print, 50); }}><Printer className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" title={e.status === "PENDING" ? "Edit or mark as paid" : "Edit"} onClick={() => setEditing(e)} data-testid="expense-edit"><Pencil className="h-4 w-4" /></Button>
                  {user?.role === "ADMIN" && <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Delete" onClick={() => remove(e)}><Trash2 className="h-4 w-4" /></Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {rows.length > 0 && <StockPagination currentPage={safePage} totalPages={totalPages} pageSize={pageSize} totalItems={rows.length} onPageChange={setPage} onPageSizeChange={(s) => { setPageSize(s); setPage(1); }} />}
      </div>

      {editing && (
        <ExpenseDialog
          key={editing === "new" ? "new" : editing.id}
          expense={editing === "new" ? null : editing}
          suppliers={(vendorRes?.data || []).map((v) => ({ id: String(v.id), name: v.name || v.companyName || "Supplier" }))}
          purposes={[...new Set(rows.map((e) => e.purpose))]}
          onClose={() => setEditing(null)}
          onSaved={refetch}
        />
      )}

      <div className="hidden">
        <div ref={receiptRef} className="p-10 text-black bg-white text-sm">
          {receipt && (
            <>
              <div className="text-center border-b pb-3 mb-4">
                <div className="text-lg font-bold">{settingsRes?.data?.businessName}</div>
                {settingsRes?.data?.phone && <div>{settingsRes.data.phone}</div>}
                <div className="font-semibold mt-2">Expense Receipt</div>
              </div>
              {([["Voucher no.", receipt.voucherNumber], ["Date", day(receipt.expenseDate)], ["Purpose", receipt.purpose], ["Paid to", receipt.vendorName], ["Bill no.", receipt.billNumber], ["Amount", formatCurrency(receipt.amount)], [`GST ${receipt.gstPercent}%`, receipt.taxAmount ? formatCurrency(receipt.taxAmount) : null], ["Total", formatCurrency(receipt.totalAmount)], ["Payment", receipt.status === "PAID" ? `${paymentMethodLabel(receipt.method)} on ${day(receipt.paidAt)}` : "Pending"], ["Reference", receipt.referenceNumber], ["Remark", receipt.remark]] as const)
                .filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between py-1 border-b border-dashed"><span>{k}</span><span className="font-medium">{v}</span></div>)}
              <div className="flex justify-between mt-16"><span>Received by</span><span>Authorised by</span></div>
            </>
          )}
        </div>
      </div>
    </PageContainer>
  );
}

export default function ExpensesPage() {
  return (
    <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}>
      <Suspense fallback={<div className="py-8 text-center text-sm text-muted-foreground">Loading expenses…</div>}>
        <Expenses />
      </Suspense>
    </ProtectedRoute>
  );
}
