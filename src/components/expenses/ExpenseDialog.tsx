"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchClient } from "@/lib/api-client";
import { EXPENSE_TYPES, type Expense, type ExpenseType } from "@/lib/expenses";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethodCode } from "@/lib/payment-methods";
import { formatCurrency } from "@/lib/utils";

interface ExpenseDialogProps {
  /** The expense being edited, or null for a new one. Remount with a `key` per expense. */
  expense: Expense | null;
  suppliers: { id: string; name: string }[];
  /** Purposes used before, offered while typing. */
  purposes: string[];
  onClose: () => void;
  onSaved: () => void;
}

const localDay = (iso?: string | null) => new Date(iso || Date.now()).toLocaleDateString("en-CA");

export function ExpenseDialog({ expense, suppliers, purposes, onClose, onSaved }: ExpenseDialogProps) {
  const [type, setType] = useState<ExpenseType>(expense?.type || "PETTY");
  const [expenseDate, setExpenseDate] = useState(() => localDay(expense?.expenseDate));
  const [purpose, setPurpose] = useState(expense?.purpose || "");
  const [amount, setAmount] = useState(expense ? String(expense.amount / 100) : "");
  const [gst, setGst] = useState(String(expense?.gstPercent ?? 18));
  const [vendorId, setVendorId] = useState(expense?.vendorId || "");
  const [billNumber, setBillNumber] = useState(expense?.billNumber || "");
  const [status, setStatus] = useState<"PAID" | "PENDING">(expense?.status || "PAID");
  const [method, setMethod] = useState<PaymentMethodCode>(expense?.method || "CASH");
  const [paidDate, setPaidDate] = useState(() => localDay(expense?.paidAt));
  const [reference, setReference] = useState(expense?.referenceNumber || "");
  const [remark, setRemark] = useState(expense?.remark || "");
  const [saving, setSaving] = useState(false);

  const isBill = type === "BILL";
  const base = Math.round((parseFloat(amount) || 0) * 100);
  const total = base + (isBill ? Math.round((base * (parseFloat(gst) || 0)) / 100) : 0);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await fetchClient(expense ? `/expenses/${expense.id}` : "/expenses", {
        method: expense ? "PUT" : "POST",
        data: {
          type, expenseDate, purpose, amount: base, gstPercent: isBill ? parseFloat(gst) || 0 : 0,
          vendorId: isBill ? vendorId : null, vendorName: isBill ? suppliers.find((s) => s.id === vendorId)?.name : null,
          billNumber: isBill ? billNumber : null, status, method, paidDate: status === "PAID" ? paidDate : null, referenceNumber: reference, remark,
        },
      });
      toast.success(expense ? `${expense.voucherNumber} updated` : "Expense saved");
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not save the expense");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{expense ? `Edit ${expense.voucherNumber}` : "New expense"}</DialogTitle>
            <DialogDescription>Petty expenses are small cash spends. Use a bill expense when there is a supplier invoice with GST.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => { if (v) setType(v as ExpenseType); }}>
                <SelectTrigger id="expense-type" className="w-full"><SelectValue>{EXPENSE_TYPES[type]}</SelectValue></SelectTrigger>
                <SelectContent>{Object.entries(EXPENSE_TYPES).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expense-date">Expense date</Label>
              <Input id="expense-date" type="date" required value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </div>
            <div className="space-y-1.5 col-span-2">
              <Label htmlFor="expense-purpose">Purpose</Label>
              <Input id="expense-purpose" required minLength={2} list="expense-purposes" placeholder="Rent, electricity, tea, courier…" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
              <datalist id="expense-purposes">{purposes.map((p) => <option key={p} value={p} />)}</datalist>
            </div>
            {isBill && (
              <>
                <div className="space-y-1.5">
                  <Label>Supplier</Label>
                  <Select value={vendorId || "none"} onValueChange={(v) => setVendorId(!v || v === "none" ? "" : v)}>
                    <SelectTrigger id="expense-vendor" className="w-full"><SelectValue>{suppliers.find((s) => s.id === vendorId)?.name || "Not listed"}</SelectValue></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not listed</SelectItem>
                      {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="expense-bill">Supplier bill no.</Label>
                  <Input id="expense-bill" value={billNumber} onChange={(e) => setBillNumber(e.target.value)} />
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="expense-amount">{isBill ? "Amount before GST (₹)" : "Amount (₹)"}</Label>
              <Input id="expense-amount" type="number" required min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            {isBill && (
              <div className="space-y-1.5">
                <Label htmlFor="expense-gst">GST %</Label>
                <Input id="expense-gst" type="number" min="0" max="100" step="0.01" value={gst} onChange={(e) => setGst(e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Payment</Label>
              <Select value={status} onValueChange={(v) => { if (v) setStatus(v as "PAID" | "PENDING"); }}>
                <SelectTrigger id="expense-status" className="w-full"><SelectValue>{status === "PAID" ? "Paid" : "Pending"}</SelectValue></SelectTrigger>
                <SelectContent><SelectItem value="PAID">Paid</SelectItem><SelectItem value="PENDING">Pending</SelectItem></SelectContent>
              </Select>
            </div>
            {status === "PAID" && (
              <>
                <div className="space-y-1.5">
                  <Label>Paid by</Label>
                  <Select value={method} onValueChange={(v) => { if (v) setMethod(v as PaymentMethodCode); }}>
                    <SelectTrigger id="expense-method" className="w-full"><SelectValue>{PAYMENT_METHOD_LABELS[method]}</SelectValue></SelectTrigger>
                    <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="expense-paid-date">Paid on</Label>
                  <Input id="expense-paid-date" type="date" required value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="expense-reference">Reference no.</Label>
                  <Input id="expense-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
                </div>
              </>
            )}
            <div className="space-y-1.5 col-span-2">
              <Label htmlFor="expense-remark">Remark</Label>
              <Textarea id="expense-remark" rows={2} value={remark} onChange={(e) => setRemark(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="items-center">
            <span className="mr-auto text-sm">Total <span className="font-semibold" data-testid="expense-total">{formatCurrency(total)}</span></span>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" id="expense-save" disabled={saving}>{saving ? "Saving…" : "Save expense"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
