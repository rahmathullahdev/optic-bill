"use client";

import { useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { DateRangeFields, datesFor } from "@/components/accounts/DateRange";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProfitLossTab } from "@/components/reports/tabs/ProfitLossTab";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFetch } from "@/hooks/useApi";
import type { BalanceSheet } from "@/lib/accounts/books";
import { formatCurrency } from "@/lib/utils";

const statement = (id: string) => `/accounts/statement?ledgerId=${encodeURIComponent(id)}`;

function Side({ title, groups, extra, total }: { title: string; groups: BalanceSheet["assets"]; extra: [string, number][]; total: number }) {
  return (
    <div className="flex flex-col rounded-xl border bg-card">
      <div className="border-b px-5 py-3 font-semibold">{title}</div>
      <div className="flex-1 py-2">
        {groups.filter((g) => g.ledgers.length).map((g) => (
          <details key={g.type} className="px-5 py-1.5" open={g.ledgers.length <= 8}>
            <summary className="flex cursor-pointer justify-between font-medium"><span>{g.label}</span><span>{formatCurrency(g.amount)}</span></summary>
            {g.ledgers.map((l) => <Link key={l.id} href={statement(l.id)} className="flex justify-between pl-4 py-0.5 text-sm text-muted-foreground hover:underline"><span>{l.name}</span><span>{formatCurrency(l.amount)}</span></Link>)}
          </details>
        ))}
        {extra.filter(([, amount]) => amount).map(([label, amount]) => <div key={label} className="flex justify-between px-5 py-1.5 font-medium"><span>{label}</span><span>{formatCurrency(amount)}</span></div>)}
      </div>
      <div className="flex justify-between border-t bg-muted/40 px-5 py-3 font-semibold"><span>Total</span><span data-testid={`total-${title.toLowerCase()}`}>{formatCurrency(total)}</span></div>
    </div>
  );
}

export default function BalanceSheetPage() {
  const [dates, setDates] = useState(() => datesFor("fy"));
  const { data: res, isLoading, error } = useFetch<{ data: BalanceSheet }>(`/accounts/balance-sheet?endDate=${dates.endDate}`, { instant: true });
  const d = res?.data;
  const asOn = new Date(`${dates.endDate}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  return (
    <PageContainer title="Profit & Loss, Balance Sheet" description="The result of the period you choose, and what the shop owned and owed at the end of it."
      action={<Button variant="outline" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Print</Button>}>
      <div className="flex flex-wrap items-center gap-2 mb-4"><DateRangeFields value={dates} onChange={setDates} /></div>
      <Tabs defaultValue="balance">
        <TabsList><TabsTrigger value="balance">Balance sheet</TabsTrigger><TabsTrigger value="profit">Trading and P&amp;L</TabsTrigger><TabsTrigger value="trial">Trial balance</TabsTrigger></TabsList>
        <TabsContent value="profit" className="pt-4"><ProfitLossTab range={dates} /></TabsContent>
        {error ? <p className="pt-4 text-destructive">Could not load the balance sheet. Reload the page to try again.</p> : !d ? <p className="pt-4 text-muted-foreground">Loading…</p> : (
          <>
            <TabsContent value="balance" className={`pt-4 space-y-3 ${isLoading ? "opacity-60" : ""}`}>
              <p className="text-sm text-muted-foreground">As on {asOn}, whole shop.</p>
              <div className="grid gap-4 lg:grid-cols-2">
                <Side title="Liabilities" groups={d.liabilities} extra={[["Advances from customers", d.customerAdvances], [d.profit < 0 ? "Loss so far" : "Profit so far", d.profit]]} total={d.totalLiabilities} />
                <Side title="Assets" groups={d.assets} extra={[["Advances to suppliers", d.supplierAdvances]]} total={d.totalAssets} />
              </div>
              <p className="text-xs text-muted-foreground">Stock is valued at purchase price. Stock added without a purchase bill, and counts or cost changes since, are shown under capital and counted as if they were there from the start. Profit is everything earned up to this date. Enter the cash, bank, loans and capital you started with as opening balance vouchers.</p>
            </TabsContent>
            <TabsContent value="trial" className="pt-4">
              <div className="rounded-md border bg-card overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Ledger</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {d.trial.map((t) => <TableRow key={t.id}><TableCell><Link className="hover:underline" href={statement(t.id)}>{t.name}</Link></TableCell><TableCell className="text-muted-foreground">{t.type}</TableCell><TableCell className="text-right">{t.debit ? formatCurrency(t.debit) : ""}</TableCell><TableCell className="text-right">{t.credit ? formatCurrency(t.credit) : ""}</TableCell></TableRow>)}
                    <TableRow className="font-semibold bg-muted/40"><TableCell colSpan={2}>Total</TableCell><TableCell className="text-right">{formatCurrency(d.trialDebit)}</TableCell><TableCell className="text-right">{formatCurrency(d.trialCredit)}</TableCell></TableRow>
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          </>
        )}
      </Tabs>
    </PageContainer>
  );
}
