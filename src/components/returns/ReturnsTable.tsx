"use client";

import { formatCurrency } from "@/lib/utils";
import { RETURN_REASONS } from "@/lib/returns/lines";

export interface ReturnRow {
  id: string;
  returnNumber: string;
  billLabel: string;
  partyLabel: string;
  date: string;
  reason?: string;
  itemCount: number;
  amount: number;
  extra?: string;
}

interface ReturnsTableProps {
  rows: ReturnRow[];
  billHeader: string;
  partyHeader: string;
  extraHeader?: string;
}

export function reasonLabel(value?: string): string {
  return RETURN_REASONS.find((r) => r.value === value)?.label || value || "—";
}

/** Simple list of recorded returns, shared by the sales and purchase return pages. */
export function ReturnsTable({ rows, billHeader, partyHeader, extraHeader }: ReturnsTableProps) {
  return (
    <div className="rounded-xl border border-border overflow-x-auto shadow-sm">
      <table className="min-w-full divide-y divide-border text-sm">
        <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-4 py-3 text-left">Return No</th>
            <th className="px-4 py-3 text-left">{billHeader}</th>
            <th className="px-4 py-3 text-left">{partyHeader}</th>
            <th className="px-4 py-3 text-left">Date</th>
            <th className="px-4 py-3 text-left">Reason</th>
            {extraHeader && <th className="px-4 py-3 text-left">{extraHeader}</th>}
            <th className="px-4 py-3 text-right">Items</th>
            <th className="px-4 py-3 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="bg-card divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/30">
              <td className="px-4 py-3 font-mono font-medium">{r.returnNumber}</td>
              <td className="px-4 py-3 font-mono">{r.billLabel}</td>
              <td className="px-4 py-3 text-muted-foreground">{r.partyLabel}</td>
              <td className="px-4 py-3 text-muted-foreground">{new Date(r.date).toLocaleDateString()}</td>
              <td className="px-4 py-3">{reasonLabel(r.reason)}</td>
              {extraHeader && <td className="px-4 py-3">{r.extra || "—"}</td>}
              <td className="px-4 py-3 text-right">{r.itemCount}</td>
              <td className="px-4 py-3 text-right font-mono">{formatCurrency(r.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
