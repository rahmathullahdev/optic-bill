"use client";

import { NavLink as Link } from "@/components/layout/NavLink";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";
import { reasonLabel } from "@/components/returns/ReturnsTable";
import { REFUND_METHODS } from "@/lib/returns/lines";
import type { ApiInvoice } from "@/types/order";

export interface OrderReturn {
  id: string;
  returnNumber?: string;
  createdAt?: string;
  reason?: string;
  refundMethod?: string;
  returnValue?: number;
  refundAmount?: number;
  adjustedAmount?: number;
  notes?: string;
  items?: { productId: string; productName?: string; quantity: number; amount?: number }[];
}

/** Quantity returned per product, from the returns recorded against an order. */
export function returnedByProduct(returns: OrderReturn[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of returns) for (const it of r.items || []) out[String(it.productId)] = (out[String(it.productId)] || 0) + (Number(it.quantity) || 0);
  return out;
}

interface OrderReturnsCardProps {
  invoice: ApiInvoice;
  returns: OrderReturn[];
}

/** The sales returns recorded against an order, shown on the order page itself. */
export function OrderReturnsCard({ invoice, returns }: OrderReturnsCardProps) {
  const canReturn = !["VOID", "DRAFT", "CANCELLED"].includes(String(invoice.status));
  return (
    <div className="bg-card p-6 rounded-lg border border-border shadow-sm" data-testid="order-returns">
      <div className="flex items-center justify-between border-b border-border pb-2 mb-4 gap-2">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2"><Undo2 className="h-5 w-5 text-primary" /> Returns</h2>
        {canReturn && (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/sales/returns?invoice=${encodeURIComponent(invoice.id)}`} data-testid="order-return-items">Return items</Link>
          </Button>
        )}
      </div>
      {returns.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing has been returned on this order.</p>
      ) : (
        <ul className="divide-y divide-border">
          {returns.map((r) => {
            const value = Number(r.returnValue ?? r.refundAmount) || 0;
            const refund = Number(r.refundAmount) || 0;
            const adjusted = Number(r.adjustedAmount) || 0;
            return (
              <li key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-start gap-3" data-testid="order-return">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/sales/returns?search=${encodeURIComponent(r.returnNumber || "")}`} className="font-mono text-xs text-primary hover:underline">{r.returnNumber || "Return"}</Link>
                    <span className="text-xs text-muted-foreground">{r.createdAt ? new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : ""}</span>
                    <span className="text-xs text-muted-foreground">· {reasonLabel(r.reason)}</span>
                  </div>
                  <div className="text-sm mt-0.5">
                    {(r.items || []).map((it) => `${it.productName || it.productId} × ${it.quantity}`).join(", ")}
                  </div>
                  {r.notes && <div className="text-xs text-muted-foreground mt-0.5 whitespace-pre-wrap">{r.notes}</div>}
                </div>
                <div className="text-sm text-right sm:min-w-[160px]">
                  <div className="font-mono font-medium">{formatCurrency(value)}</div>
                  <div className="text-xs text-muted-foreground">
                    {adjusted > 0 && <div>Adjusted against balance {formatCurrency(adjusted)}</div>}
                    {refund > 0 && <div>Refunded {formatCurrency(refund)} by {REFUND_METHODS.find((m) => m.value === r.refundMethod)?.label || r.refundMethod}</div>}
                    {adjusted === 0 && refund === 0 && <div>No money moved</div>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
