"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StockPagination } from "@/components/inventory/StockPagination";
import { presetRange } from "@/components/reports/RangePicker";
import { useAuth } from "@/lib/auth-context";
import { fetchClient } from "@/lib/api-client";
import { exportToXLSX } from "@/lib/export";
import { REGISTERS, RegisterColumn, RegisterData, RegisterKey } from "@/lib/reports/register-types";
import { formatCurrency } from "@/lib/utils";

const isRight = (c: RegisterColumn) => c.kind === "money" || c.kind === "number";

function show(c: RegisterColumn, value: any): string {
  if (value === null || value === undefined || value === "") return "—";
  if (c.kind === "money") return formatCurrency(value);
  if (c.kind === "date") return new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  if (c.kind === "datetime") return new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  return String(value);
}

/** Line-by-line lists for any period, each with search, totals and Excel. */
export function RegistersTab() {
  const { user } = useAuth();
  const router = useRouter();
  // A link such as /reports?tab=registers&list=challans opens that list.
  const asked = useSearchParams().get("list") || "";
  const [type, setType] = useState<RegisterKey>(asked in REGISTERS ? (asked as RegisterKey) : "purchases");
  const [from, setFrom] = useState(() => presetRange("month").startDate);
  const [to, setTo] = useState(() => presetRange("month").endDate);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [result, setResult] = useState<{ key: string; data?: RegisterData; error?: string } | null>(null);
  const config = REGISTERS[type];
  const key = `type=${type}${config.dated ? `&startDate=${from}&endDate=${to}` : ""}`;

  useEffect(() => {
    let alive = true;
    fetchClient<{ data: RegisterData }>(`/reports/registers?${key}`)
      .then((res) => { if (alive) setResult({ key, data: res.data }); })
      .catch((e) => { if (alive) setResult({ key, error: e?.data?.message || e?.message || "Could not load this report" }); });
    return () => { alive = false; };
  }, [key]);

  // Until the answer for this exact report arrives, the last one must not show under its name.
  const ready = result?.key === key;
  const columns = (ready && result.data?.columns) || [];
  const q = search.trim().toLowerCase();
  const rows = ((ready && result.data?.rows) || []).filter((r) => !q || columns.some((c) => show(c, r[c.key]).toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  const total = (c: RegisterColumn) => rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);

  const exportExcel = () => exportToXLSX(
    rows.map((r) => Object.fromEntries(columns.map((c) => [c.key, isRight(c) ? (Number(r[c.key]) || 0) / (c.kind === "money" ? 100 : 1) : r[c.key] ? show(c, r[c.key]) : ""]))),
    columns.map((c) => ({ header: c.header, key: c.key })),
    `${type}${config.dated ? `_${from}_${to}` : ""}`,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={type} onValueChange={(v) => { setType((v as RegisterKey) || "purchases"); setPage(1); setSearch(""); }}>
          <SelectTrigger id="register-type" className="w-[240px]"><SelectValue>{config.label}</SelectValue></SelectTrigger>
          <SelectContent>
            {(Object.keys(REGISTERS) as RegisterKey[]).filter((k) => !("adminOnly" in REGISTERS[k]) || user?.role === "ADMIN").map((k) => <SelectItem key={k} value={k}>{REGISTERS[k].label}</SelectItem>)}
          </SelectContent>
        </Select>
        {config.dated && (
          <>
            <Input type="date" aria-label="From" className="w-[150px]" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            <span className="text-sm text-muted-foreground">to</span>
            <Input type="date" aria-label="To" className="w-[150px]" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
          </>
        )}
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="register-search" className="pl-8" placeholder="Search this list" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Button variant="outline" id="register-export" onClick={exportExcel} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Excel</Button>
        <span className="ml-auto text-sm text-muted-foreground">{ready ? `${rows.length} row${rows.length === 1 ? "" : "s"}` : "Loading..."}</span>
      </div>

      <div className="overflow-x-auto rounded-md border bg-card">
        <Table>
          <TableHeader><TableRow>{columns.map((c) => <TableHead key={c.key} className={isRight(c) ? "text-right" : ""}>{c.header}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {rows.slice((current - 1) * size, current * size).map((r) => (
              <TableRow key={r.id} data-testid="register-row" className={r.href ? "cursor-pointer" : ""} onClick={() => r.href && router.push(r.href)}>
                {columns.map((c) => <TableCell key={c.key} className={isRight(c) ? "text-right whitespace-nowrap" : c.kind ? "whitespace-nowrap text-muted-foreground" : "max-w-[280px] truncate"} title={c.kind ? undefined : show(c, r[c.key])}>{show(c, r[c.key])}</TableCell>)}
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={Math.max(1, columns.length)} className="h-24 text-center text-muted-foreground">{!ready ? "Loading..." : result.error || (type === "logins" ? "No sign-ins recorded in these dates. Recording started when this report was added." : "Nothing to show.")}</TableCell></TableRow>}
          </TableBody>
          {rows.length > 0 && columns.some((c) => c.sum) && (
            <TableFooter>
              <TableRow>{columns.map((c, i) => <TableCell key={c.key} className={isRight(c) ? "text-right font-semibold whitespace-nowrap" : "font-semibold"}>{c.sum ? show(c, total(c)) : i === 0 ? "Total" : ""}</TableCell>)}</TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
      {rows.length > size && <StockPagination currentPage={current} totalPages={pages} pageSize={size} totalItems={rows.length} onPageChange={setPage} onPageSizeChange={(n) => { setSize(n); setPage(1); }} />}
    </div>
  );
}
