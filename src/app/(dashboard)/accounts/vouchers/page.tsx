"use client";

import { Suspense, useRef, useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { useSearchParams } from "next/navigation";
import { useReactToPrint } from "react-to-print";
import { toast } from "sonner";
import { Download, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import { DateRangeFields, datesFor } from "@/components/accounts/DateRange";
import { PrintableVoucher } from "@/components/accounts/PrintableVoucher";
import { VoucherDialog } from "@/components/accounts/VoucherDialog";
import { PageContainer } from "@/components/layout/PageContainer";
import { StockPagination } from "@/components/inventory/StockPagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { useLedgers } from "@/hooks/useLedgers";
import { VOUCHER_TYPES, type Voucher, type VoucherLine } from "@/lib/accounts/groups";
import { fetchClient } from "@/lib/api-client";
import { exportToXLSX } from "@/lib/export";
import { formatCurrency } from "@/lib/utils";
import type { ApiSettings } from "@/services/settings.service";

type Row = Omit<Voucher, "lines"> & { lines: (VoucherLine & { ledger: string })[] };
const TYPES: Record<string, string> = { all: "All types", own: "Entered by hand", ...VOUCHER_TYPES };
const debitOf = (v: Row) => v.lines.reduce((s, l) => s + l.debit, 0);

function Vouchers() {
  const asked = useSearchParams().get("search") || "";
  const { ledgers, refetch: reloadLedgers } = useLedgers();
  const [search, setSearch] = useState(asked);
  const [type, setType] = useState("all");
  const [dates, setDates] = useState(() => datesFor(asked ? "fy" : "month"));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [printing, setPrinting] = useState<Row | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const print = useReactToPrint({ contentRef: printRef, documentTitle: printing?.number || "voucher" });
  const { data: settingsRes } = useFetch<{ data: ApiSettings }>("/settings");

  const filters = new URLSearchParams({ search: useDebounce(search, 300), startDate: dates.startDate, endDate: dates.endDate, ...(type === "own" ? { own: "1" } : { type }) });
  const { data: res, isLoading, error, refetch } = useFetch<{ data: Row[]; meta: { total: number; pageCount: number } }>(`/accounts/vouchers?${filters}&page=${page - 1}&limit=${pageSize}`, { instant: true });
  const rows = res?.data || [];

  const remove = async (v: Row) => {
    if (!window.confirm(`Delete voucher ${v.number} (${formatCurrency(debitOf(v))})?`)) return;
    try { await fetchClient(`/accounts/vouchers/${v.id}`, { method: "DELETE" }); toast.success(`${v.number} deleted`); refetch(); } catch (err: any) { toast.error(err?.data?.message || err?.message || "Could not delete the voucher"); }
  };
  const exportExcel = async () => {
    try {
      const all = await fetchClient<{ data: Row[] }>(`/accounts/vouchers?${filters}&page=0&limit=5000`);
      exportToXLSX(
        all.data.flatMap((v) => v.lines.map((l) => ({ date: new Date(v.date).toLocaleDateString("en-IN"), number: v.number, type: VOUCHER_TYPES[v.type], ledger: l.ledger, debit: l.debit ? l.debit / 100 : "", credit: l.credit ? l.credit / 100 : "", narration: v.narration, branch: v.branchName || "" }))),
        [["Date", "date"], ["Voucher", "number"], ["Type", "type"], ["Ledger", "ledger"], ["Debit", "debit"], ["Credit", "credit"], ["Narration", "narration"], ["Branch", "branch"]].map(([header, key]) => ({ header, key })),
        `vouchers_${dates.startDate}_${dates.endDate}`,
      );
    } catch { toast.error("Could not export the vouchers"); }
  };

  return (
    <PageContainer title="Vouchers" description="Every entry in the books. Bills, payments and expenses make their own; add one by hand for anything else."
      action={<><Button variant="outline" onClick={exportExcel} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Export to Excel</Button><Button id="voucher-new" onClick={() => setEditing("new")}><Plus className="mr-2 h-4 w-4" />New Voucher</Button></>}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="voucher-search" className="pl-8" placeholder="Number, ledger or narration" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select value={type} onValueChange={(v) => { setType(v || "all"); setPage(1); }}>
          <SelectTrigger id="voucher-filter" className="w-44"><SelectValue>{TYPES[type]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(TYPES).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <DateRangeFields value={dates} onChange={(d) => { setDates(d); setPage(1); }} />
      </div>
      <div className="rounded-md border bg-card overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Voucher</TableHead><TableHead>Ledgers</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {isLoading || error || !rows.length ? (
              <TableRow><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">{error ? "Could not load the vouchers. Reload the page to try again." : isLoading ? "Loading vouchers…" : "No vouchers found."}</TableCell></TableRow>
            ) : rows.map((v) => (
              <TableRow key={v.id} className="align-top" data-testid="voucher-row">
                <TableCell className="whitespace-nowrap">{new Date(v.date).toLocaleDateString("en-IN")}</TableCell>
                <TableCell>
                  {v.href && !v.own ? <RecordLink href={v.href} className="font-medium hover:underline">{v.number}</RecordLink> : <span className="font-medium">{v.number}</span>}
                  <div><Badge variant={v.own ? "default" : "secondary"}>{VOUCHER_TYPES[v.type]}</Badge></div>
                </TableCell>
                <TableCell>{v.lines.map((l, i) => <div key={i} className={l.credit ? "pl-6" : ""}>{l.ledger}</div>)}{v.narration && <div className="text-xs text-muted-foreground">{v.narration}</div>}</TableCell>
                <TableCell className="text-right">{v.lines.map((l, i) => <div key={i}>{l.debit ? formatCurrency(l.debit) : " "}</div>)}</TableCell>
                <TableCell className="text-right">{v.lines.map((l, i) => <div key={i}>{l.credit ? formatCurrency(l.credit) : " "}</div>)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon" className="h-8 w-8" title="Print voucher" data-testid="voucher-print" onClick={() => { setPrinting(v); setTimeout(print, 50); }}><Printer className="h-4 w-4" /></Button>
                  {v.own && <><Button variant="ghost" size="icon" className="h-8 w-8" title="Edit" onClick={() => setEditing(v)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Delete" onClick={() => remove(v)}><Trash2 className="h-4 w-4" /></Button></>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <StockPagination currentPage={page} totalPages={res?.meta.pageCount || 1} pageSize={pageSize} totalItems={res?.meta.total || 0} onPageChange={setPage} onPageSizeChange={(s) => { setPageSize(s); setPage(1); }} />
      </div>
      <div className="hidden"><PrintableVoucher ref={printRef} voucher={printing} shop={settingsRes?.data} /></div>
      {editing && <VoucherDialog key={editing === "new" ? "new" : editing.id} voucher={editing === "new" ? null : editing} ledgers={ledgers} onClose={() => setEditing(null)} onSaved={() => { refetch(); reloadLedgers(); }} />}
    </PageContainer>
  );
}

export default function VouchersPage() {
  return <Suspense><Vouchers /></Suspense>;
}
