"use client";

import { useEffect, useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { Loader2, Wallet } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { OrderService } from "@/services/order.service";
import { formatCurrency } from "@/lib/utils";
import type { ApiInvoice, ApiPayment } from "@/types/order";

interface PaymentDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: ApiInvoice | null;
}

const fmtDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

/**
 * Every payment taken on a bill, straight from the list, like the reference
 * ERP's "View Payment Details" popup on Sales History.
 */
export function PaymentDetailsDialog({ open, onOpenChange, invoice }: PaymentDetailsDialogProps) {
  const [payments, setPayments] = useState<ApiPayment[] | null>(null);

  useEffect(() => {
    if (!open || !invoice) return;
    let alive = true;
    Promise.resolve().then(() => { if (alive) setPayments(null); });
    OrderService.getOrderById(invoice.id)
      .then((full) => { if (alive) setPayments(full.payments || []); })
      .catch(() => { if (alive) setPayments(invoice.payments || []); });
    return () => { alive = false; };
  }, [open, invoice]);

  const grand = Number(invoice?.grandTotal ?? 0);
  const paid = Number(invoice?.paidAmount ?? invoice?.amountPaid ?? 0);
  const balance = Math.max(0, Number(invoice?.balanceAmount ?? grand - paid));
  const refunded = invoice?.status === "REFUNDED" || invoice?.status === "VOID";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="payment-details">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Wallet className="h-5 w-5 text-primary" /> Payments on {invoice?.invoiceNumber}</DialogTitle>
          <DialogDescription>
            {invoice?.customerName || "Walk-in Customer"} · Total {formatCurrency(grand)} · Paid {formatCurrency(paid)} · Balance <span className={balance > 0 ? "text-destructive font-medium" : ""}>{formatCurrency(balance)}</span>
          </DialogDescription>
        </DialogHeader>

        {payments === null ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading payments…</div>
        ) : payments.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">No payments recorded on this bill.</p>
        ) : (
          <div className="rounded-md border border-border overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-3 py-2 text-left">Mode</th>
                  <th className="px-3 py-2 text-left">Reference</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((p, i) => (
                  <tr key={`${p.id || i}`} data-testid="payment-row">
                    <td className="px-3 py-2 whitespace-nowrap">{fmtDateTime(p.createdAt)}</td>
                    <td className="px-3 py-2">{p.paymentMethod}</td>
                    <td className="px-3 py-2 text-muted-foreground break-all">{p.referenceNumber || "—"}</td>
                    <td className="px-3 py-2 text-right font-medium">{formatCurrency(Number(p.amount || 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {refunded && <p className="text-xs text-muted-foreground">This bill was {invoice?.status === "VOID" ? "voided" : "refunded"}; its payments are returned to the customer.</p>}

        <DialogFooter>
          {invoice && balance > 0 && !refunded && (
            <Button asChild variant="outline"><RecordLink href={`/orders/${invoice.id}`}>Record payment</RecordLink></Button>
          )}
          <Button onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
