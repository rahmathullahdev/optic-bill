"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { LedgerPicker } from "@/components/accounts/LedgerPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchClient } from "@/lib/api-client";
import { MANUAL_VOUCHER_TYPES, canEnterByHand, isMoneyLedger, natureOf, type Ledger, type ManualVoucherType, type Voucher } from "@/lib/accounts/groups";
import { dayKey } from "@/lib/dates";
import { formatCurrency } from "@/lib/utils";

const HELP: Record<ManualVoucherType, string> = {
  RECEIPT: "Money that came in and is not a customer paying a bill, such as capital, a loan or interest.",
  PAYMENT: "Money that went out and is not an expense or a supplier payment, such as drawings or a loan instalment.",
  CONTRA: "Cash put in the bank, or drawn from it.",
  JOURNAL: "Any other entry. Debits and credits must be equal.",
  OPENING: "What a ledger held before you started using this system.",
};
const paise = (v: string) => Math.round((parseFloat(v) || 0) * 100);
const rupees = (n: number) => (n ? String(n / 100) : "");
interface Row { key: number; ledgerId: string; debit: string; credit: string }

/** Enters or edits a voucher. Remount with a `key` per voucher. */
export function VoucherDialog({ voucher, ledgers, onClose, onSaved }: { voucher: Voucher | null; ledgers: Ledger[]; onClose: () => void; onSaved: () => void }) {
  const first = (side: "debit" | "credit") => voucher?.lines.find((l) => l[side] > 0)?.ledgerId || "";
  const opening = voucher?.lines.find((l) => l.ledgerId !== "opening-balances");
  const [type, setType] = useState<ManualVoucherType>((voucher?.type as ManualVoucherType) || "RECEIPT");
  const [date, setDate] = useState(() => dayKey(voucher ? new Date(voucher.date) : new Date()));
  const [narration, setNarration] = useState(voucher?.narration || "");
  const [from, setFrom] = useState(first("credit"));
  const [to, setTo] = useState(first("debit"));
  const [amount, setAmount] = useState(rupees(voucher?.lines.reduce((s, l) => s + l.debit, 0) || 0));
  const [openingId, setOpeningId] = useState(opening?.ledgerId || "");
  const [side, setSide] = useState<"Dr" | "Cr" | null>(opening ? (opening.debit ? "Dr" : "Cr") : null);
  const [rows, setRows] = useState<Row[]>(() => voucher?.lines.map((l, i) => ({ key: i, ledgerId: l.ledgerId, debit: rupees(l.debit), credit: rupees(l.credit) })) || [0, 1].map((key) => ({ key, ledgerId: "", debit: "", credit: "" })));
  const [saving, setSaving] = useState(false);

  // A voucher with several lines on a side can only be edited line by line.
  const byLine = type === "JOURNAL" || (type === "OPENING" ? false : (voucher?.lines.length || 0) > 2);
  const usable = ledgers.filter(canEnterByHand);
  const money = usable.filter(isMoneyLedger);
  const openingLedger = ledgers.find((l) => l.id === openingId);
  const openingSide = side || (openingLedger && ["LIABILITY", "INCOME"].includes(natureOf(openingLedger)) ? "Cr" : "Dr");
  const total = (k: "debit" | "credit") => rows.reduce((s, r) => s + paise(r[k]), 0);
  const gap = total("debit") - total("credit");
  const update = (key: number, change: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));

  const lines = () => {
    if (byLine) return rows.filter((r) => r.ledgerId || r.debit || r.credit).map((r) => ({ ledgerId: r.ledgerId, debit: paise(r.debit), credit: paise(r.credit) }));
    const a = paise(amount);
    if (type === "OPENING") {
      const dr = openingSide === "Dr";
      return [{ ledgerId: openingId, debit: dr ? a : 0, credit: dr ? 0 : a }, { ledgerId: "opening-balances", debit: dr ? 0 : a, credit: dr ? a : 0 }];
    }
    return [{ ledgerId: to, debit: a, credit: 0 }, { ledgerId: from, debit: 0, credit: a }];
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetchClient<{ data: Voucher }>(voucher ? `/accounts/vouchers/${voucher.id}` : "/accounts/vouchers", { method: voucher ? "PUT" : "POST", data: { type, date, narration, lines: lines() } });
      toast.success(`${res.data.number} saved`);
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not save the voucher");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={`max-h-[90vh] overflow-y-auto ${byLine ? "sm:max-w-2xl" : "sm:max-w-lg"}`}>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader><DialogTitle>{voucher ? `Edit ${voucher.number}` : "New voucher"}</DialogTitle><DialogDescription>{HELP[type]}</DialogDescription></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => v && setType(v as ManualVoucherType)} disabled={!!voucher}>
                <SelectTrigger id="voucher-type" className="w-full"><SelectValue>{MANUAL_VOUCHER_TYPES[type]}</SelectValue></SelectTrigger>
                <SelectContent>{Object.entries(MANUAL_VOUCHER_TYPES).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label htmlFor="voucher-date">Date</Label><Input id="voucher-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
            {byLine ? (
              <div className="col-span-2 space-y-2">
                <div className="grid grid-cols-[1fr_7rem_7rem_2rem] gap-2 text-xs text-muted-foreground"><span>Ledger</span><span className="text-right">Debit ₹</span><span className="text-right">Credit ₹</span><span /></div>
                {rows.map((r, i) => (
                  <div key={r.key} className="grid grid-cols-[1fr_7rem_7rem_2rem] gap-2">
                    <LedgerPicker id={`voucher-ledger-${i}`} ledgers={usable} value={r.ledgerId} onChange={(ledgerId) => update(r.key, { ledgerId })} />
                    <Input aria-label="Debit" className="text-right" type="number" min="0" step="0.01" value={r.debit} onChange={(e) => update(r.key, { debit: e.target.value, credit: e.target.value ? "" : r.credit })} />
                    <Input aria-label="Credit" className="text-right" type="number" min="0" step="0.01" value={r.credit} onChange={(e) => update(r.key, { credit: e.target.value, debit: e.target.value ? "" : r.debit })} />
                    <Button type="button" variant="ghost" size="icon" aria-label="Remove line" disabled={rows.length <= 2} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><X className="h-4 w-4" /></Button>
                  </div>
                ))}
                <div className="flex items-center justify-between">
                  <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, { key: Math.max(...rs.map((r) => r.key)) + 1, ledgerId: "", debit: gap < 0 ? rupees(-gap) : "", credit: gap > 0 ? rupees(gap) : "" }])}><Plus className="mr-1 h-4 w-4" />Add line</Button>
                  <span className={`text-sm ${gap ? "text-destructive" : "text-muted-foreground"}`}>{gap ? `${formatCurrency(Math.abs(gap))} more on the ${gap > 0 ? "debit" : "credit"} side` : `Total ${formatCurrency(total("debit"))}`}</span>
                </div>
              </div>
            ) : type === "OPENING" ? (
              <>
                <div className="space-y-1.5 col-span-2"><Label>Ledger</Label><LedgerPicker id="voucher-opening" ledgers={usable.filter((l) => l.id !== "opening-balances")} value={openingId} onChange={(id) => { setOpeningId(id); setSide(null); }} /></div>
                <div className="space-y-1.5"><Label htmlFor="voucher-amount">Balance ₹</Label><Input id="voucher-amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
                <div className="space-y-1.5">
                  <Label>Side</Label>
                  <Select value={openingSide} onValueChange={(v) => v && setSide(v as "Dr" | "Cr")}>
                    <SelectTrigger id="voucher-side" className="w-full"><SelectValue>{openingSide === "Dr" ? "Debit (shop has it)" : "Credit (shop owes it)"}</SelectValue></SelectTrigger>
                    <SelectContent><SelectItem value="Dr">Debit (shop has it)</SelectItem><SelectItem value="Cr">Credit (shop owes it)</SelectItem></SelectContent>
                  </Select>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5"><Label>{type === "RECEIPT" ? "Received from" : "Paid from"}</Label><LedgerPicker id="voucher-from" ledgers={type === "RECEIPT" ? usable.filter((l) => !isMoneyLedger(l)) : money} value={from} onChange={setFrom} /></div>
                <div className="space-y-1.5"><Label>{type === "PAYMENT" ? "Paid to" : "Received in"}</Label><LedgerPicker id="voucher-to" ledgers={type === "PAYMENT" ? usable.filter((l) => !isMoneyLedger(l)) : money} value={to} onChange={setTo} /></div>
                <div className="space-y-1.5"><Label htmlFor="voucher-amount">Amount ₹</Label><Input id="voucher-amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
              </>
            )}
            <div className="space-y-1.5 col-span-2"><Label htmlFor="voucher-narration">Narration</Label><Input id="voucher-narration" value={narration} onChange={(e) => setNarration(e.target.value)} /></div>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button id="voucher-save" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
