"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ReportCard } from "@/components/reports/ReportCard";
import { AlertCircle, Wallet, Clock } from "lucide-react";
import { ReportService, DuesReportData } from "@/services/report.service";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";

/** Who owes the shop (unpaid invoice balances, aged) and who has paid ahead. */
export function DuesTab() {
  const [data, setData] = useState<DuesReportData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    ReportService.getDuesReport()
      .then((d) => { if (active) setData(d); })
      .catch((error) => console.error("Failed to fetch dues", error))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <div className="flex h-64 items-center justify-center"><OpticsLoader size="lg" /></div>;
  if (!data) return <div className="p-4 text-center text-muted-foreground">Failed to load dues.</div>;

  const { totals } = data;
  const dateOf = (s: string | null) => (s ? new Date(s).toLocaleDateString() : "—");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <ReportCard title="Customer dues" value={formatCurrency(totals.dueAmount)} icon={AlertCircle} description={`${totals.dueCount} unpaid / part-paid invoices`} />
        <ReportCard title="Overdue 30+ days" value={formatCurrency(totals.aging.d31to60 + totals.aging.d61to90 + totals.aging.over90)} icon={Clock} description={`${formatCurrency(totals.aging.over90)} older than 90 days`} />
        <ReportCard title="Customer advances" value={formatCurrency(totals.advanceAmount)} icon={Wallet} description={`${totals.advanceCount} invoices paid above bill value`} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[["0–30 days", totals.aging.current], ["31–60 days", totals.aging.d31to60], ["61–90 days", totals.aging.d61to90], ["Over 90 days", totals.aging.over90]].map(([label, value]) => (
          <div key={String(label)} className="p-4 rounded-lg bg-muted/30 border border-border">
            <div className="text-xs uppercase text-muted-foreground">{label}</div>
            <div className="text-xl font-bold mt-1">{formatCurrency(Number(value))}</div>
          </div>
        ))}
      </div>

      <div className="bg-card rounded-xl border border-border shadow-sm overflow-x-auto">
        <div className="px-6 pt-5 pb-3 text-lg font-medium">Outstanding invoices</div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Age</TableHead>
              <TableHead className="text-right">Bill</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Due</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.dues.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Nothing outstanding. 🎉</TableCell></TableRow>
            ) : data.dues.map((r) => (
              <TableRow key={r.id} data-testid="due-row">
                <TableCell><Link href={`/invoices/${r.id}`} className="font-mono text-primary hover:underline">{r.invoiceNumber}</Link></TableCell>
                <TableCell>
                  <div className="font-medium">{r.customerId ? <Link href={`/customers/${r.customerId}`} className="hover:underline">{r.customerName}</Link> : r.customerName}</div>
                  <div className="text-xs text-muted-foreground">{r.customerPhone}</div>
                </TableCell>
                <TableCell className="text-muted-foreground">{dateOf(r.date)}</TableCell>
                <TableCell className={`text-right ${r.ageDays > 30 ? "text-red-600 font-medium" : ""}`}>{r.ageDays}d</TableCell>
                <TableCell className="text-right">{formatCurrency(r.total)}</TableCell>
                <TableCell className="text-right">{formatCurrency(r.paid)}</TableCell>
                <TableCell className="text-right font-semibold">{formatCurrency(r.balance)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {data.advances.length > 0 && (
        <div className="bg-card rounded-xl border border-border shadow-sm overflow-x-auto">
          <div className="px-6 pt-5 pb-3 text-lg font-medium">Advances held</div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Bill</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Advance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.advances.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><Link href={`/invoices/${r.id}`} className="font-mono text-primary hover:underline">{r.invoiceNumber}</Link></TableCell>
                  <TableCell className="font-medium">{r.customerName}</TableCell>
                  <TableCell className="text-muted-foreground">{dateOf(r.date)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(r.total)}</TableCell>
                  <TableCell className="text-right">{formatCurrency(r.paid)}</TableCell>
                  <TableCell className="text-right font-semibold text-green-600">{formatCurrency(r.advance)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
