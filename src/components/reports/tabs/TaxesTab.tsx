"use client";

import { useEffect, useState } from "react";
import { ReportCard } from "@/components/reports/ReportCard";
import { Receipt, ArrowDownToLine, ArrowUpFromLine, Scale } from "lucide-react";
import { ReportService, PaymentSummaryData, GstReportData } from "@/services/report.service";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RangePicker, RangePreset, presetRange } from "@/components/reports/RangePicker";
import { formatCurrency } from "@/lib/utils";

/** GST output (collected on sales) vs input (paid on purchases), month by month. */
export function TaxesTab() {
  const [preset, setPreset] = useState<RangePreset>("fy");
  const [gst, setGst] = useState<GstReportData | null>(null);
  const [payments, setPayments] = useState<PaymentSummaryData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const { startDate, endDate } = presetRange(preset);
    Promise.resolve().then(() => { if (active) setLoading(true); });
    Promise.all([ReportService.getGstReport(startDate, endDate), ReportService.getPaymentSummary(startDate, endDate)])
      .then(([g, p]) => { if (active) { setGst(g); setPayments(p); } })
      .catch((error) => console.error("Failed to fetch GST data", error))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [preset]);

  const totals = gst?.totals || {};
  const totalPayments = payments.reduce((acc, curr) => acc + curr.total, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-medium">GST Summary</h3>
        <RangePicker id="gst-range" value={preset} onChange={setPreset} />
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center"><OpticsLoader size="lg" /></div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <ReportCard title="Output GST (on sales)" value={formatCurrency(totals.outputTax || 0)} icon={ArrowUpFromLine} description={`${totals.invoices || 0} invoices, less returns · taxable ${formatCurrency(totals.salesTaxable || 0)}`} />
            <ReportCard title="Input GST (on purchases)" value={formatCurrency(totals.inputTax || 0)} icon={ArrowDownToLine} description={`${totals.purchases || 0} purchase bills, less returns · taxable ${formatCurrency(totals.purchaseTaxable || 0)}`} />
            <ReportCard title={(totals.netPayable || 0) >= 0 ? "Net GST payable" : "Net GST credit"} value={formatCurrency(Math.abs(totals.netPayable || 0))} icon={Scale} description="Output minus input" />
            <ReportCard title="Payments received" value={formatCurrency(totalPayments)} icon={Receipt} description="All payment methods" />
          </div>

          <div className="bg-card rounded-xl border border-border shadow-sm overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Sales (taxable)</TableHead>
                  <TableHead className="text-right">CGST</TableHead>
                  <TableHead className="text-right">SGST</TableHead>
                  <TableHead className="text-right">IGST</TableHead>
                  <TableHead className="text-right">Output GST</TableHead>
                  <TableHead className="text-right">Purchases (taxable)</TableHead>
                  <TableHead className="text-right">Input GST</TableHead>
                  <TableHead className="text-right">Net payable</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(gst?.months || []).length === 0 ? (
                  <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-8">No invoices, purchases or returns in this period.</TableCell></TableRow>
                ) : (gst?.months || []).map((m) => (
                  <TableRow key={m.month} data-testid="gst-row">
                    <TableCell className="font-medium">{m.label}</TableCell>
                    <TableCell className="text-right">{formatCurrency(m.salesTaxable)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(m.outputCgst)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(m.outputSgst)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(m.outputIgst)}</TableCell>
                    <TableCell className="text-right font-medium">{formatCurrency(m.outputTax)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(m.purchaseTaxable)}</TableCell>
                    <TableCell className="text-right font-medium">{formatCurrency(m.inputTax)}</TableCell>
                    <TableCell className={`text-right font-semibold ${m.netPayable < 0 ? "text-green-600" : ""}`}>{formatCurrency(m.netPayable)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="bg-card rounded-xl border border-border shadow-sm p-6">
            <h3 className="text-lg font-medium mb-4">Collection by Payment Method</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {payments.length > 0 ? (
                payments.map((method, i) => (
                  <div key={i} className="p-4 rounded-lg bg-muted/30 border border-border flex flex-col">
                    <span className="text-sm text-muted-foreground uppercase">{method.paymentMethod}</span>
                    <span className="text-2xl font-bold mt-1">{formatCurrency(method.total)}</span>
                  </div>
                ))
              ) : (
                <div className="col-span-full py-8 text-center text-muted-foreground">No payments collected in this period</div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
