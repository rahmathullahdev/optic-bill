"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/utils";
import type { VendorLedger } from "@/lib/vendors/ledger";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethodCode } from "@/lib/payment-methods";
import { ApiVendor } from "@/services/vendor.service";
import { toast } from "sonner";
import { Plus, Loader2 } from "lucide-react";

const fmtDate = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-IN") : "—");

/** Money paid to a supplier, on account or against one of their bills. */
export function RecordVendorPaymentDialog({ open, onOpenChange, vendor, ledger, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; vendor: ApiVendor; ledger?: VendorLedger | null; onSaved: () => void }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethodCode>("CASH");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [purchaseId, setPurchaseId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const bills = (ledger?.rows || []).filter((r) => r.type === "PURCHASE");

  const submit = async () => {
    const rupees = parseFloat(amount);
    if (!Number.isFinite(rupees) || rupees <= 0) return toast.error("Enter the amount paid");
    setSaving(true);
    try {
      await fetchClient(`/vendors/${encodeURIComponent(vendor.id)}/payments`, {
        method: "POST",
        data: { amount: Math.round(rupees * 100), method, paymentDate: date ? new Date(`${date}T12:00:00`).toISOString() : undefined, referenceNumber: reference.trim() || undefined, purchaseId: purchaseId || undefined, notes: notes.trim() || undefined },
      });
      toast.success(`Payment of ${formatCurrency(Math.round(rupees * 100))} recorded for ${vendor.name}`);
      setAmount(""); setReference(""); setNotes(""); setPurchaseId("");
      onOpenChange(false);
      onSaved();
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not record payment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]" id="vendor-payment-dialog">
        <DialogHeader>
          <DialogTitle>Record payment to {vendor.name}</DialogTitle>
          <DialogDescription>{ledger ? `Payable now ${formatCurrency(Math.max(0, ledger.summary.balance))}.` : "Money paid to this supplier."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="vendor-pay-amount">Amount (₹) *</Label>
              <Input id="vendor-pay-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vendor-pay-date">Date</Label>
              <Input id="vendor-pay-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Method</Label>
              <Select value={method} onValueChange={(v) => v && setMethod(v as PaymentMethodCode)}>
                <SelectTrigger id="vendor-pay-method" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vendor-pay-ref">Reference</Label>
              <Input id="vendor-pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR, cheque no…" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Against bill (optional)</Label>
            <Select value={purchaseId || "none"} onValueChange={(v) => setPurchaseId(!v || v === "none" ? "" : v)}>
              <SelectTrigger id="vendor-pay-bill" className="w-full"><SelectValue placeholder="On account" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">On account (no specific bill)</SelectItem>
                {bills.map((b) => <SelectItem key={b.id} value={b.purchaseId || b.id}>{b.reference} · {formatCurrency(b.credit)} · {fmtDate(b.date)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vendor-pay-notes">Notes</Label>
            <Input id="vendor-pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving} id="vendor-pay-save">{saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}Save payment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

