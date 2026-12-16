"use client";

import { useEffect, useState } from "react";
import { Loader2, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isOrder } from "@/lib/invoices/stage";
import { OrderService } from "@/services/order.service";
import { formatCurrency } from "@/lib/utils";
import type { ApiInvoice, PaymentMethod } from "@/types/order";

interface DeliverOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: ApiInvoice | null;
  onDone?: () => void;
}

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "CARD", label: "Card" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
];

/**
 * One step to hand over an order: collect the balance (if any) and mark the
 * order and its lab jobs delivered, like "Confirm Sale" on the reference ERP.
 */
export function DeliverOrderDialog({ open, onOpenChange, invoice, onDone }: DeliverOrderDialogProps) {
  const grand = Number(invoice?.grandTotal ?? 0);
  const paid = Number(invoice?.paidAmount ?? invoice?.amountPaid ?? 0);
  const balanceDue = Math.max(0, Number(invoice?.balanceAmount ?? grand - paid));

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (!alive) return;
      setAmount(balanceDue > 0 ? (balanceDue / 100).toFixed(2) : "0.00");
      setMethod("CASH");
      setReference("");
      setIsSubmitting(false);
    });
    return () => { alive = false; };
  }, [open, balanceDue]);

  const collectPaise = Math.round((parseFloat(amount) || 0) * 100);
  const shortBy = balanceDue - collectPaise;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    if (collectPaise < 0 || collectPaise > balanceDue) { toast.error("Amount must be between 0 and the balance due."); return; }
    setIsSubmitting(true);
    try {
      if (collectPaise > 0) await OrderService.addPayment(invoice.id, { method, amount: collectPaise, reference: reference || undefined });
      const done = await OrderService.updateDeliveryStatus(invoice.id, "DELIVERED");
      const billed = isOrder(invoice) ? `. Bill ${done.invoiceNumber}` : "";
      toast.success((collectPaise > 0 ? `Collected ${formatCurrency(collectPaise)} and delivered ${invoice.invoiceNumber}` : `${invoice.invoiceNumber} marked delivered`) + billed);
      onOpenChange(false);
      onDone?.();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Failed to deliver order");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" data-testid="deliver-dialog">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><PackageCheck className="h-5 w-5 text-emerald-600" /> Deliver {invoice?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              {balanceDue > 0
                ? `Collect the balance and hand over the order. ${invoice?.customerName || "The customer"} still owes ${formatCurrency(balanceDue)}.`
                : "This order is fully paid. Confirm to mark it and its lab jobs delivered."}
              {isOrder(invoice) && " It gets its bill number now."}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-md border border-border bg-muted/40 p-3 text-sm space-y-1">
            <div className="flex justify-between"><span className="text-muted-foreground">Total</span><span>{formatCurrency(grand)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Paid so far</span><span>{formatCurrency(paid)}</span></div>
            <div className="flex justify-between font-semibold"><span>Balance due</span><span className={balanceDue > 0 ? "text-destructive" : ""}>{formatCurrency(balanceDue)}</span></div>
          </div>

          {balanceDue > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <Label htmlFor="deliver-amount">Collect now (₹)</Label>
                <Input id="deliver-amount" type="number" step="0.01" min="0" max={(balanceDue / 100).toFixed(2)} value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <Label htmlFor="deliver-method">Payment method</Label>
                <Select value={method} onValueChange={(v) => v && setMethod(v as PaymentMethod)}>
                  <SelectTrigger id="deliver-method" className="w-full h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {method !== "CASH" && (
                <div className="space-y-1.5 col-span-2">
                  <Label htmlFor="deliver-ref">Reference / transaction no.</Label>
                  <Input id="deliver-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Optional" />
                </div>
              )}
              {shortBy > 0 && (
                <p className="col-span-2 text-xs text-amber-700" data-testid="deliver-short">
                  {formatCurrency(shortBy)} will stay due on this order after delivery.
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting || !invoice} className="bg-emerald-600 hover:bg-emerald-700 text-white" data-testid="deliver-confirm">
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {collectPaise > 0 ? `Collect ${formatCurrency(collectPaise)} & Deliver` : "Mark Delivered"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
