"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ReportCard } from "@/components/reports/ReportCard";
import { PackageX, Ban, CalendarX } from "lucide-react";
import { ReportService, LossDamageData } from "@/services/report.service";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RangePicker, RangePreset, presetRange } from "@/components/reports/RangePicker";
import { formatCurrency } from "@/lib/utils";

const REASON_LABEL: Record<string, string> = { damage: "Damaged", loss: "Lost / stolen", expired: "Expired" };

/** Stock written off through adjustments marked damaged, lost or expired. */
export function LossDamageTab() {
  const [preset, setPreset] = useState<RangePreset>("fy");
  const [data, setData] = useState<LossDamageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const { startDate, endDate } = presetRange(preset);
    Promise.resolve().then(() => { if (active) setLoading(true); });
    ReportService.getLossDamage(startDate, endDate)
      .then((d) => { if (active) setData(d); })
      .catch((error) => console.error("Failed to fetch loss & damage", error))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [preset]);

  const byReason = (key: string) => data?.byReason.find((r) => r.reason === key) || { quantity: 0, value: 0 };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-medium">Loss &amp; Damage</h3>
        <div className="flex items-center gap-2">
          <RangePicker id="loss-range" value={preset} onChange={setPreset} />
          <Button variant="outline" size="sm" asChild><Link href="/inventory/audit">Stock Audit</Link></Button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center"><OpticsLoader size="lg" /></div>
      ) : !data ? (
        <div className="p-4 text-center text-muted-foreground">Failed to load.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <ReportCard title="Damaged" value={formatCurrency(byReason("damage").value)} icon={PackageX} description={`${byReason("damage").quantity} units at cost`} />
            <ReportCard title="Lost / stolen" value={formatCurrency(byReason("loss").value)} icon={Ban} description={`${byReason("loss").quantity} units at cost`} />
            <ReportCard title="Expired" value={formatCurrency(byReason("expired").value)} icon={CalendarX} description={`${byReason("expired").quantity} units at cost`} />
          </div>

          <div className="bg-card rounded-xl border border-border shadow-sm overflow-x-auto">
            <div className="px-6 pt-5 pb-3 flex items-center justify-between">
              <span className="text-lg font-medium">Write-offs</span>
              <span className="text-sm text-muted-foreground">{data.totals.entries} entries · {data.totals.quantity} units · {formatCurrency(data.totals.value)}</span>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit cost</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No damaged, lost or expired stock recorded in this period.</TableCell></TableRow>
                ) : data.rows.map((r) => (
                  <TableRow key={r.id} data-testid="loss-row">
                    <TableCell className="text-muted-foreground whitespace-nowrap">{new Date(r.date).toLocaleDateString()}</TableCell>
                    <TableCell>
                      <div className="font-medium">{r.productName}</div>
                      <div className="text-xs text-muted-foreground font-mono">{r.sku}</div>
                    </TableCell>
                    <TableCell><Badge variant="outline">{REASON_LABEL[r.reason] || r.reason}</Badge></TableCell>
                    <TableCell className="text-right">{r.quantity}</TableCell>
                    <TableCell className="text-right">{formatCurrency(r.unitCost)}</TableCell>
                    <TableCell className="text-right font-medium">{formatCurrency(r.value)}</TableCell>
                    <TableCell className="text-muted-foreground text-xs max-w-[280px] truncate" title={r.notes}>{r.notes}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
