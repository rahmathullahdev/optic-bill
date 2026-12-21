"use client";

import { ReactNode, useState } from "react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import { RETURN_REASONS } from "@/lib/returns/lines";

export interface ReturnRowItem {
  name: string;
  sku?: string;
  quantity: number;
  amount?: number;
}

export interface ReturnRow {
  id: string;
  returnNumber: string;
  billLabel: string;
  /** Link for the bill number (order page, purchase page) */
  billHref?: string;
  /** Shown under the bill number, e.g. the order date */
  billSub?: string;
  partyLabel: string;
  partyHref?: string;
  /** Shown under the party, e.g. the mobile number */
  partySub?: string;
  date: string;
  reason?: string;
  items: ReturnRowItem[];
  amount: number;
  /** Second line under the amount, e.g. how it was refunded */
  amountSub?: string;
  extra?: string;
  notes?: string;
}

interface ReturnsTableProps {
  rows: ReturnRow[];
  billHeader: string;
  partyHeader: string;
  extraHeader?: string;
  /** Rendered under the table inside the same frame, e.g. pagination. */
  footer?: ReactNode;
}

export function reasonLabel(value?: string): string {
  return RETURN_REASONS.find((r) => r.value === value)?.label || value || "—";
}

function dateTime(value: string): { date: string; time: string } {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return { date: "—", time: "" };
  return {
    date: d.toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }),
    time: d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
  };
}

/** List of recorded returns with their items, shared by the sales and purchase return pages. */
export function ReturnsTable({ rows, billHeader, partyHeader, extraHeader, footer }: ReturnsTableProps) {
  const [notesOf, setNotesOf] = useState<ReturnRow | null>(null);

  return (
    <div className="rounded-xl border border-border shadow-sm bg-card">
      <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-border text-sm">
        <thead className="bg-muted/50 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-3 py-3 text-left">Return No</th>
            <th className="px-3 py-3 text-left">{billHeader}</th>
            <th className="px-3 py-3 text-left">{partyHeader}</th>
            <th className="px-3 py-3 text-left">Items</th>
            <th className="px-3 py-3 text-left">Return Date</th>
            <th className="px-3 py-3 text-left">Reason</th>
            {extraHeader && <th className="px-3 py-3 text-left">{extraHeader}</th>}
            <th className="px-3 py-3 text-right">Amount</th>
            <th className="px-3 py-3 text-right">Notes</th>
          </tr>
        </thead>
        <tbody className="bg-card divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-muted/30 align-top" data-testid="return-row">
              <td className="px-3 py-3 font-mono font-medium whitespace-nowrap">{r.returnNumber}</td>
              <td className="px-3 py-3 whitespace-nowrap">
                {r.billHref ? (
                  <RecordLink href={r.billHref} className="font-mono text-primary hover:underline">{r.billLabel}</RecordLink>
                ) : (
                  <span className="font-mono">{r.billLabel}</span>
                )}
                {r.billSub && <div className="text-xs text-muted-foreground">{r.billSub}</div>}
              </td>
              <td className="px-3 py-3 min-w-[140px]">
                {r.partyHref ? (
                  <RecordLink href={r.partyHref} className="text-primary hover:underline" data-testid="return-party">{r.partyLabel}</RecordLink>
                ) : (
                  <span className="text-muted-foreground" data-testid="return-party">{r.partyLabel}</span>
                )}
                {r.partySub && <div className="text-xs text-muted-foreground" data-testid="return-phone">{r.partySub}</div>}
              </td>
              <td className="px-3 py-3 min-w-[170px]">
                {r.items.length === 0 ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <ul className="space-y-0.5">
                    {r.items.map((it, i) => (
                      <li key={i} data-testid="return-item">
                        <span>{it.name}</span>
                        <span className="text-muted-foreground"> × {it.quantity}</span>
                        {it.sku && <span className="text-xs text-muted-foreground"> · {it.sku}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </td>
              <td className="px-3 py-3 text-muted-foreground whitespace-nowrap">
                <div>{dateTime(r.date).date}</div>
                <div className="text-xs">{dateTime(r.date).time}</div>
              </td>
              <td className="px-3 py-3 min-w-[100px]">{reasonLabel(r.reason)}</td>
              {extraHeader && <td className="px-3 py-3">{r.extra || "—"}</td>}
              <td className="px-3 py-3 text-right font-mono">
                <div className="whitespace-nowrap">{formatCurrency(r.amount)}</div>
                {r.amountSub && <div className="text-xs font-sans text-muted-foreground max-w-[200px] ml-auto">{r.amountSub}</div>}
              </td>
              <td className="px-3 py-3 text-right">
                {r.notes ? (
                  <Button variant="ghost" size="icon" className="h-8 w-8" title="View notes" onClick={() => setNotesOf(r)} data-testid="return-notes">
                    <MessageSquareText className="h-4 w-4" />
                  </Button>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {footer}

      <Dialog open={!!notesOf} onOpenChange={(o) => !o && setNotesOf(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Notes on {notesOf?.returnNumber}</DialogTitle>
            <DialogDescription>{notesOf ? `${notesOf.billLabel} · ${notesOf.partyLabel}` : ""}</DialogDescription>
          </DialogHeader>
          <p className="text-sm whitespace-pre-wrap" data-testid="return-notes-text">{notesOf?.notes}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
