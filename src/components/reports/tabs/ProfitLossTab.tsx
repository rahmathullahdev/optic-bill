"use client";

import { useState } from "react";
import { RangePicker, presetRange, type RangePreset } from "@/components/reports/RangePicker";
import { useFetch } from "@/hooks/useApi";
import type { ProfitLossData } from "@/lib/reports/ledgers";
import { formatCurrency } from "@/lib/utils";

/** Sales less cost of goods, write-offs and expenses, all without GST. */
export function ProfitLossTab({ range }: { range?: { startDate: string; endDate: string } } = {}) {
  const [preset, setPreset] = useState<RangePreset>("month");
  const { startDate, endDate } = range || presetRange(preset);
  const { data: res, isLoading, error } = useFetch<{ data: ProfitLossData }>(`/reports/profit-loss?startDate=${startDate}&endDate=${endDate}`);
  const d = res?.data;

  const row = (label: string, value: number, opts: { minus?: boolean; strong?: boolean; sub?: boolean } = {}) => (
    <div key={label} className={`flex justify-between px-6 py-2 ${opts.strong ? "font-semibold border-t bg-muted/40" : ""} ${opts.sub ? "pl-12 text-sm text-muted-foreground" : ""}`}>
      <span>{label}</span><span className={opts.strong && value < 0 ? "text-destructive" : ""}>{opts.minus && value ? "−" : ""}{formatCurrency(value)}</span>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-medium">Profit &amp; Loss</h3>
        {!range && <RangePicker id="pl-range" value={preset} onChange={setPreset} />}
      </div>
      {error ? <p className="text-destructive">Could not load profit and loss. Reload the page to try again.</p> : !d ? <p className="text-muted-foreground">Loading…</p> : (
        <div className={`max-w-2xl bg-card rounded-xl border border-border shadow-sm py-2 ${isLoading ? "opacity-60" : ""}`} data-testid="profit-loss">
          {row(`Sales (${d.invoices} bills)`, d.sales)}
          {row("Goods returned", d.returns, { minus: true })}
          {row("Net sales", d.netSales, { strong: true })}
          {row("Cost of goods sold", d.goodsCost, { minus: true })}
          {d.purchaseCharges !== 0 && row(d.purchaseCharges > 0 ? "Purchase charges" : "Extra discount on purchases", Math.abs(d.purchaseCharges), { minus: d.purchaseCharges > 0 })}
          {row("Gross profit", d.grossProfit, { strong: true })}
          {row("Stock written off", d.writeOffs, { minus: true })}
          {row("Expenses", d.expenses, { minus: true })}
          {d.expensesByPurpose.map((e) => row(e.purpose, e.amount, { sub: true }))}
          {d.otherExpenses.map((e) => row(`${e.name} (voucher)`, e.amount, { minus: true }))}
          {d.otherIncome.map((e) => row(`${e.name} (voucher)`, e.amount))}
          {row(d.netProfit < 0 ? "Net loss" : "Net profit", d.netProfit, { strong: true })}
          <p className="px-6 py-3 text-xs text-muted-foreground">
            All figures are without GST. Stock bought in this period: {formatCurrency(d.purchases)}; it counts as a cost only when it is sold.
            {d.missingCost > 0 && ` ${d.missingCost} sold line(s) have no purchase price, so profit is overstated until it is filled in.`}
          </p>
        </div>
      )}
    </div>
  );
}
