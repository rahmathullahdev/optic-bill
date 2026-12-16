"use client";

import { useEffect, useState } from "react";
import { ReportCard } from "@/components/reports/ReportCard";
import { Boxes, DollarSign, Tag } from "lucide-react";
import { ReportService, ClosingStockData } from "@/services/report.service";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";
import { exportToCSV } from "@/lib/export";

/** Stock on hand right now, valued at cost and at selling price, per category. */
export function ClosingStockTab() {
  const [data, setData] = useState<ClosingStockData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    ReportService.getClosingStock()
      .then((d) => { if (active) setData(d); })
      .catch((error) => console.error("Failed to fetch closing stock", error))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <div className="flex h-64 items-center justify-center"><OpticsLoader size="lg" /></div>;
  if (!data) return <div className="p-4 text-center text-muted-foreground">Failed to load closing stock.</div>;

  const { totals } = data;
  const margin = totals.retailValue - totals.costValue;

  const exportCsv = () =>
    exportToCSV(
      data.categories.map((c) => ({ ...c, costValue: (c.costValue / 100).toFixed(2), retailValue: (c.retailValue / 100).toFixed(2) })),
      [
        { header: "Category", key: "category" },
        { header: "Products", key: "products" },
        { header: "In stock", key: "inStockProducts" },
        { header: "Units", key: "units" },
        { header: "Value at cost (INR)", key: "costValue" },
        { header: "Value at retail (INR)", key: "retailValue" },
      ],
      `closing-stock-${data.asOf.slice(0, 10)}`
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-medium">Closing Stock as on {new Date(data.asOf).toLocaleString()}</h3>
        <Button variant="outline" size="sm" onClick={exportCsv} disabled={data.categories.length === 0}>Export CSV</Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <ReportCard title="Units on hand" value={totals.units.toLocaleString()} icon={Boxes} description={`${totals.inStockProducts} of ${totals.products} tracked products in stock`} />
        <ReportCard title="Value at cost" value={formatCurrency(totals.costValue)} icon={DollarSign} description="Stock × purchase price" />
        <ReportCard title="Value at retail" value={formatCurrency(totals.retailValue)} icon={Tag} description={`Potential margin ${formatCurrency(margin)}`} />
      </div>

      <div className="bg-card rounded-xl border border-border shadow-sm overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Products</TableHead>
              <TableHead className="text-right">In stock</TableHead>
              <TableHead className="text-right">Units</TableHead>
              <TableHead className="text-right">Value at cost</TableHead>
              <TableHead className="text-right">Value at retail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.categories.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">No tracked products.</TableCell></TableRow>
            ) : data.categories.map((c) => (
              <TableRow key={c.categoryId} data-testid="closing-row">
                <TableCell className="font-medium">{c.category}</TableCell>
                <TableCell className="text-right">{c.products}</TableCell>
                <TableCell className="text-right">{c.inStockProducts}</TableCell>
                <TableCell className="text-right">{c.units}</TableCell>
                <TableCell className="text-right">{formatCurrency(c.costValue)}</TableCell>
                <TableCell className="text-right">{formatCurrency(c.retailValue)}</TableCell>
              </TableRow>
            ))}
            {data.categories.length > 0 && (
              <TableRow className="font-semibold bg-muted/30">
                <TableCell>Total</TableCell>
                <TableCell className="text-right">{totals.products}</TableCell>
                <TableCell className="text-right">{totals.inStockProducts}</TableCell>
                <TableCell className="text-right">{totals.units}</TableCell>
                <TableCell className="text-right">{formatCurrency(totals.costValue)}</TableCell>
                <TableCell className="text-right">{formatCurrency(totals.retailValue)}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
