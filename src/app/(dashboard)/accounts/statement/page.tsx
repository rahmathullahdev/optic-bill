"use client";

import { Suspense, useRef, useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { useSearchParams } from "next/navigation";
import { useReactToPrint } from "react-to-print";
import { Download, Printer } from "lucide-react";
import { DateRangeFields, datesFor } from "@/components/accounts/DateRange";
import { LedgerPicker } from "@/components/accounts/LedgerPicker";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { useLedgers } from "@/hooks/useLedgers";
import type { StatementRow } from "@/lib/accounts/books";
import { LEDGER_TYPES, VOUCHER_TYPES, drCr, type Ledger } from "@/lib/accounts/groups";
import { exportToXLSX } from "@/lib/export";
import { formatCurrency } from "@/lib/utils";

interface Statement { ledger: Ledger; opening: number; debit: number; credit: number; closing: number; rows: StatementRow[] }
const day = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("en-IN");
const signed = (n: number) => `${formatCurrency(Math.abs(n))} ${drCr(n)}`.trim();

function AccountStatement() {
  const asked = useSearchParams().get("ledgerId") || "cash";
  const { ledgers } = useLedgers();
  const [ledgerId, setLedgerId] = useState(asked);
  const [dates, setDates] = useState(() => datesFor("month"));
  const ref = useRef<HTMLDivElement>(null);
  const print = useReactToPrint({ contentRef: ref, documentTitle: "account-statement" });
  const { data: res, isLoading, error } = useFetch<{ data: Statement }>(`/accounts/statement?ledgerId=${encodeURIComponent(ledgerId)}&startDate=${dates.startDate}&endDate=${dates.endDate}`, { instant: true });
  const d = res?.data;

  const exportExcel = () => d && exportToXLSX(
    [{ date: day(dates.startDate), particulars: "Opening balance", balance: signed(d.opening) }, ...d.rows.map((r) => ({ ...r, date: day(r.date), type: VOUCHER_TYPES[r.type], debit: r.debit / 100 || "", credit: r.credit / 100 || "", balance: signed(r.balance) })), { date: day(dates.endDate), particulars: "Closing balance", debit: d.debit / 100, credit: d.credit / 100, balance: signed(d.closing) }],
    [["Date", "date"], ["Voucher", "number"], ["Type", "type"], ["Particulars", "particulars"], ["Narration", "narration"], ["Debit", "debit"], ["Credit", "credit"], ["Balance", "balance"]].map(([header, key]) => ({ header, key })),
    `statement_${d.ledger.name.replace(/\W+/g, "-")}_${dates.startDate}_${dates.endDate}`,
  );

  return (
    <PageContainer title="Account Statement" description="Every entry in one ledger, with the balance after each."
      action={<><Button variant="outline" onClick={() => print()} disabled={!d}><Printer className="mr-2 h-4 w-4" />Print</Button><Button variant="outline" onClick={exportExcel} disabled={!d}><Download className="mr-2 h-4 w-4" />Export to Excel</Button></>}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="w-full sm:w-80"><LedgerPicker id="statement-ledger" ledgers={ledgers.filter((l) => !l.mergedInto)} value={ledgerId} onChange={setLedgerId} /></div>
        <DateRangeFields value={dates} onChange={setDates} />
      </div>
      {error ? <p className="text-destructive">Could not load the statement. Reload the page to try again.</p> : !d ? <p className="text-muted-foreground">Loading…</p> : (
        <div ref={ref} className={`rounded-md border bg-card overflow-x-auto print:border-0 print:p-8 ${isLoading ? "opacity-60" : ""}`} data-testid="statement">
          <div className="flex justify-between p-4"><div><div className="font-semibold">{d.ledger.name}</div><div className="text-sm text-muted-foreground">{LEDGER_TYPES[d.ledger.type].label}</div></div><div className="text-sm text-muted-foreground">{day(dates.startDate)} to {day(dates.endDate)}</div></div>
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Voucher</TableHead><TableHead>Particulars</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell colSpan={5} className="text-muted-foreground">Opening balance</TableCell><TableCell className="text-right">{signed(d.opening)}</TableCell></TableRow>
              {d.rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{day(r.date)}</TableCell>
                  <TableCell>{r.href ? <RecordLink className="hover:underline" href={r.href}>{r.number}</RecordLink> : r.number}<div className="text-xs text-muted-foreground">{VOUCHER_TYPES[r.type]}</div></TableCell>
                  <TableCell>{r.particulars}{r.narration && <div className="text-xs text-muted-foreground">{r.narration}</div>}</TableCell>
                  <TableCell className="text-right">{r.debit ? formatCurrency(r.debit) : ""}</TableCell><TableCell className="text-right">{r.credit ? formatCurrency(r.credit) : ""}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">{signed(r.balance)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="font-semibold bg-muted/40"><TableCell colSpan={3}>Closing balance</TableCell><TableCell className="text-right">{formatCurrency(d.debit)}</TableCell><TableCell className="text-right">{formatCurrency(d.credit)}</TableCell><TableCell className="text-right" data-testid="closing">{signed(d.closing)}</TableCell></TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </PageContainer>
  );
}

export default function StatementPage() {
  return <Suspense><AccountStatement /></Suspense>;
}
