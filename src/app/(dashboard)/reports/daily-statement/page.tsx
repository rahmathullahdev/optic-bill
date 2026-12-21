"use client";

import { useRef, useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { useReactToPrint } from "react-to-print";
import { Download, Printer } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { exportToXLSX } from "@/lib/export";
import { PAYMENT_METHODS, paymentMethodLabel } from "@/lib/payment-methods";
import type { CashEntry } from "@/lib/reports/cash-book";
import { formatCurrency } from "@/lib/utils";
import type { ApiSettings } from "@/services/settings.service";

interface Statement {
  billed: { count: number; amount: number };
  returns: { count: number; amount: number };
  received: number; refunded: number; supplierPayments: number; expenses: number; vouchers: number; net: number;
  byMethod: { method: string; in: number; out: number; net: number }[];
  entries: CashEntry[];
}

const KIND: Record<CashEntry["kind"], string> = { SALE: "Customer payment", REFUND: "Refund", SUPPLIER: "Supplier payment", EXPENSE: "Expense", VOUCHER: "Voucher" };
const PRESETS = { today: "Today", yesterday: "Yesterday", week: "This week", month: "This month", "last-month": "Last month", custom: "Custom dates" } as const;
type Preset = keyof typeof PRESETS;

const ymd = (d: Date) => d.toLocaleDateString("en-CA");
function presetDates(preset: Exclude<Preset, "custom">): { from: string; to: string } {
  const now = new Date();
  const at = (y: number, m: number, d: number) => ymd(new Date(y, m, d));
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (preset === "yesterday") return { from: at(y, m, d - 1), to: at(y, m, d - 1) };
  if (preset === "week") return { from: at(y, m, d - ((now.getDay() + 6) % 7)), to: ymd(now) };
  if (preset === "month") return { from: at(y, m, 1), to: ymd(now) };
  if (preset === "last-month") return { from: at(y, m - 1, 1), to: at(y, m, 0) };
  return { from: ymd(now), to: ymd(now) };
}
const day = (v: string) => new Date(`${v}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function DailyStatement() {
  const [preset, setPreset] = useState<Preset>("today");
  const [dates, setDates] = useState(() => presetDates("today"));
  const [method, setMethod] = useState("all");
  const printRef = useRef<HTMLDivElement>(null);
  const { data: res, isLoading, error } = useFetch<{ data: Statement }>(`/reports/daily-statement?startDate=${dates.from}&endDate=${dates.to}&method=${method}`, { instant: true });
  const { data: settingsRes } = useFetch<{ data: ApiSettings }>("/settings");
  const data = res?.data;
  const title = dates.from === dates.to ? day(dates.from) : `${day(dates.from)} to ${day(dates.to)}`;
  const fileName = `statement_${dates.from}_${dates.to}`;
  const print = useReactToPrint({ contentRef: printRef, documentTitle: fileName });
  const methodName = method === "all" ? "All payment methods" : paymentMethodLabel(method);

  // Balance after each movement, starting from zero at the start of the period.
  const rows = (data?.entries || []).map((e, i, all) => ({ ...e, balance: all.slice(0, i + 1).reduce((s, x) => s + x.amount, 0) }));

  const setDate = (patch: Partial<typeof dates>) => { setPreset("custom"); setDates((d) => ({ ...d, ...patch })); };
  const exportExcel = () => exportToXLSX(
    rows.map((e) => ({ ...e, date: new Date(e.at).toLocaleString("en-IN"), type: KIND[e.kind], method: paymentMethodLabel(e.method), in: e.amount > 0 ? e.amount / 100 : "", out: e.amount < 0 ? -e.amount / 100 : "", balance: e.balance / 100 })),
    [["Date", "date"], ["Type", "type"], ["Reference", "reference"], ["Name / purpose", "party"], ["Method", "method"], ["In", "in"], ["Out", "out"], ["Net so far", "balance"]].map(([header, key]) => ({ header, key })),
    fileName,
  );

  return (
    <PageContainer title="Daily Statement" description="What was billed, and every rupee that came in or went out, for a day or any period."
      action={<>
        <Button variant="outline" onClick={exportExcel} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Excel</Button>
        <Button onClick={() => print()} disabled={!data}><Printer className="mr-2 h-4 w-4" />Print or save PDF</Button>
      </>}>
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <Select value={preset} onValueChange={(v) => { if (!v) return; setPreset(v as Preset); if (v !== "custom") setDates(presetDates(v as Exclude<Preset, "custom">)); }}>
          <SelectTrigger id="statement-preset" className="w-40"><SelectValue>{PRESETS[preset]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(PRESETS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <Input id="statement-from" aria-label="From date" type="date" className="w-40" value={dates.from} max={dates.to} onChange={(e) => e.target.value && setDate({ from: e.target.value })} />
        <span className="text-sm text-muted-foreground">to</span>
        <Input id="statement-to" aria-label="To date" type="date" className="w-40" value={dates.to} min={dates.from} onChange={(e) => e.target.value && setDate({ to: e.target.value })} />
        <Select value={method} onValueChange={(v) => setMethod(v || "all")}>
          <SelectTrigger id="statement-method" className="w-48"><SelectValue>{methodName}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All payment methods</SelectItem>
            {PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{paymentMethodLabel(m)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {error ? <p className="text-destructive">Could not load the statement. Try another date or reload the page.</p>
        : !data ? <p className="text-muted-foreground">Loading statement…</p> : (
        <div ref={printRef} className={`space-y-6 print:p-8 print:text-black ${isLoading ? "opacity-60" : ""}`} data-testid="statement">
          <div className="hidden print:block text-center border-b pb-3">
            <div className="text-xl font-bold">{settingsRes?.data?.businessName}</div>
            <div>Statement, {title}{method === "all" ? "" : `, ${methodName}`}</div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {([
              ["Billed", data.billed.amount, `${data.billed.count} bills`],
              ["Goods returned", data.returns.amount, `${data.returns.count} returns`],
              ["Received from customers", data.received, data.refunded ? `${formatCurrency(data.refunded)} refunded` : "No refunds"],
              ["Net money in", data.net, `${formatCurrency(data.expenses)} expenses, ${formatCurrency(data.supplierPayments)} to suppliers${data.vouchers ? `, ${formatCurrency(data.vouchers)} by voucher` : ""}`],
            ] as const).map(([label, value, note]) => (
              <div key={label} className="rounded-lg border bg-card p-4"><div className="text-sm text-muted-foreground">{label}</div><div className="text-xl font-semibold">{formatCurrency(value)}</div><div className="text-xs text-muted-foreground">{note}</div></div>
            ))}
          </div>

          {method === "all" && data.byMethod.length > 0 && (
            <div className="rounded-md border bg-card overflow-x-auto">
              <Table>
                <TableHeader><TableRow><TableHead>Payment method</TableHead><TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead><TableHead className="text-right">Net</TableHead></TableRow></TableHeader>
                <TableBody>{data.byMethod.map((m) => (
                  <TableRow key={m.method} data-testid="statement-method-row"><TableCell>{paymentMethodLabel(m.method)}</TableCell><TableCell className="text-right">{formatCurrency(m.in)}</TableCell><TableCell className="text-right">{formatCurrency(m.out)}</TableCell><TableCell className="text-right font-medium">{formatCurrency(m.net)}</TableCell></TableRow>
                ))}</TableBody>
              </Table>
            </div>
          )}

          <div className="rounded-md border bg-card overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Reference</TableHead><TableHead>Name / purpose</TableHead><TableHead>Method</TableHead>
                <TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead><TableHead className="text-right">Net so far</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {rows.length === 0 ? <TableRow><TableCell colSpan={8} className="h-20 text-center text-muted-foreground">No money moved in this period.</TableCell></TableRow> : rows.map((e, i) => (
                  <TableRow key={i} data-testid="statement-entry">
                    <TableCell className="whitespace-nowrap">{new Date(e.at).toLocaleString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</TableCell>
                    <TableCell>{KIND[e.kind]}</TableCell>
                    <TableCell>{e.href ? <RecordLink href={e.href} className="text-primary hover:underline print:text-black">{e.reference || "Open"}</RecordLink> : e.reference || "—"}</TableCell>
                    <TableCell>{e.party}</TableCell>
                    <TableCell>{paymentMethodLabel(e.method)}</TableCell>
                    <TableCell className="text-right">{e.amount > 0 ? formatCurrency(e.amount) : ""}</TableCell>
                    <TableCell className="text-right">{e.amount < 0 ? formatCurrency(-e.amount) : ""}</TableCell>
                    <TableCell className="text-right">{formatCurrency(e.balance)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="hidden print:flex justify-between pt-16"><span>Cashier signature</span><span>Manager signature</span></div>
        </div>
      )}
    </PageContainer>
  );
}

export default function DailyStatementPage() {
  return <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}><DailyStatement /></ProtectedRoute>;
}
