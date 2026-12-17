"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { ReturnLinesEditor, ReturnSelection } from "@/components/returns/ReturnLinesEditor";
import { formatCurrency } from "@/lib/utils";
import { RETURN_REASONS, ReturnableLine, returnLineTax } from "@/lib/returns/lines";

export interface ReturnBill {
  id: string;
  title: string;
  subtitle?: string;
  amount?: number;
}

export interface NewReturnDialogProps<B extends ReturnBill> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  billLabel: string;
  billPlaceholder: string;
  valueLabel: string;
  /** Searches bills that can be returned against. */
  loadBills: (search: string) => Promise<B[]>;
  /** Loads the returnable lines of the chosen bill (original qty less earlier returns). */
  loadLines: (bill: B) => Promise<ReturnableLine[]>;
  /** Extra fields (refund method, debit note number…). Receives the current extra values and a setter. */
  extraFields?: (values: Record<string, string>, set: (key: string, value: string) => void) => ReactNode;
  /** Posts the return. Receives the bill, the chosen lines and the extra field values. */
  submit: (bill: B, items: { productId: string; productName: string; quantity: number }[], extra: Record<string, string>, reason: string, notes: string) => Promise<void>;
  onSaved: () => void;
  idPrefix: string;
  /** Bill to start on (e.g. opened from the order page). Applied each time the dialog opens. */
  initialBill?: B | null;
  /** When given, saving first shows these points and asks for confirmation. */
  confirmNotes?: string[];
}

/** One dialog for both sales and purchase returns: pick the bill, tick the items, give a reason. */
export function NewReturnDialog<B extends ReturnBill>({
  open,
  onOpenChange,
  title,
  description,
  billLabel,
  billPlaceholder,
  valueLabel,
  loadBills,
  loadLines,
  extraFields,
  submit,
  onSaved,
  idPrefix,
  initialBill,
  confirmNotes,
}: NewReturnDialogProps<B>) {
  const [bill, setBill] = useState<B | null>(null);
  const [lines, setLines] = useState<ReturnableLine[]>([]);
  const [linesLoading, setLinesLoading] = useState(false);
  const [selection, setSelection] = useState<ReturnSelection>({});
  const [reason, setReason] = useState("DEFECTIVE");
  const [notes, setNotes] = useState("");
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open || !initialBill) return;
    let active = true;
    Promise.resolve().then(() => active && setBill(initialBill));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialBill?.id]);

  const reset = () => {
    setBill(null);
    setLines([]);
    setSelection({});
    setReason("DEFECTIVE");
    setNotes("");
    setExtra({});
  };

  useEffect(() => {
    if (!bill) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setLinesLoading(true);
      setSelection({});
      loadLines(bill)
        .then((ls) => active && setLines(ls))
        .catch((err) => toast.error(err?.message || "Could not load bill items"))
        .finally(() => active && setLinesLoading(false));
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill?.id]);

  const chosen = useMemo(
    () =>
      lines
        .filter((l) => (selection[l.key] || 0) > 0)
        .map((l) => ({ productId: l.productId, productName: l.productName, quantity: selection[l.key], unitValue: l.unitValue, gstPercent: l.gstPercent })),
    [lines, selection]
  );
  const goods = chosen.reduce((s, c) => s + c.quantity * c.unitValue, 0);
  const gst = chosen.reduce((s, c) => s + returnLineTax(c), 0);
  const total = goods + gst;

  const handleSave = async () => {
    if (!bill) return toast.error(`Select the ${billLabel.toLowerCase()} first.`);
    if (chosen.length === 0) return toast.error("Tick at least one item to return.");
    if (confirmNotes?.length && !confirming) return setConfirming(true);
    setConfirming(false);
    setIsSaving(true);
    try {
      await submit(bill, chosen.map(({ productId, productName, quantity }) => ({ productId, productName, quantity })), extra, reason, notes.trim());
      toast.success("Return recorded");
      reset();
      onOpenChange(false);
      onSaved();
    } catch (err: any) {
      toast.error(err?.message || "Failed to record return");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Undo2 className="h-5 w-5 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>{billLabel}</Label>
            <SearchPicker<B>
              id={`${idPrefix}-bill`}
              value={bill?.id}
              selectedLabel={bill ? `${bill.title}${bill.subtitle ? ` · ${bill.subtitle}` : ""}` : undefined}
              placeholder={billPlaceholder}
              searchPlaceholder={billPlaceholder}
              emptyText="Nothing found."
              load={loadBills}
              getKey={(b) => b.id}
              onSelect={setBill}
              contentClassName="w-[300px] sm:w-[560px]"
              renderItem={(b) => (
                <div className="flex flex-1 justify-between gap-3">
                  <div className="flex flex-col">
                    <span className="font-medium">{b.title}</span>
                    {b.subtitle && <span className="text-xs text-muted-foreground">{b.subtitle}</span>}
                  </div>
                  {b.amount !== undefined && <span className="font-mono text-sm">{formatCurrency(b.amount)}</span>}
                </div>
              )}
            />
          </div>

          {bill && (
            <div className="space-y-1.5">
              <Label>Items to return</Label>
              {linesLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground p-4">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading items…
                </div>
              ) : (
                <ReturnLinesEditor lines={lines} selection={selection} onChange={setSelection} valueLabel={valueLabel} />
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Select value={reason} onValueChange={(v) => v && setReason(v)}>
                <SelectTrigger id={`${idPrefix}-reason`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RETURN_REASONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {extraFields?.(extra, (k, v) => setExtra((e) => ({ ...e, [k]: v })))}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${idPrefix}-notes`}>Notes</Label>
              <Textarea id={`${idPrefix}-notes`} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional remarks" />
            </div>
          </div>
        </div>

        <DialogFooter className="sm:justify-between items-center">
          <div className="text-sm">
            <span className="text-muted-foreground">Return value </span>
            <span className="font-bold font-mono" id={`${idPrefix}-total`}>{formatCurrency(total)}</span>
            {gst > 0 && <span className="block text-xs text-muted-foreground" id={`${idPrefix}-gst`}>Goods {formatCurrency(goods)} + GST {formatCurrency(gst)}</span>}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="button" id={`${idPrefix}-save`} onClick={handleSave} disabled={isSaving || !bill}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Record return
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>

      {confirmNotes?.length ? (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Return {chosen.reduce((s, c) => s + c.quantity, 0)} item(s) worth {formatCurrency(total)}?</AlertDialogTitle>
              <AlertDialogDescription>Please read before confirming.</AlertDialogDescription>
            </AlertDialogHeader>
            <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
              {confirmNotes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction id={`${idPrefix}-confirm`} onClick={() => void handleSave()}>Confirm return</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </Dialog>
  );
}
