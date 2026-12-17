"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WEARING_EYE_FIELDS, WEARING_FRAME_FIELDS, tidyWearing, wearingSchema, type Wearing } from "@/lib/prescriptions/wearing";

/** Frame fitting measurements of one lens; everything is optional. */
export function WearingDialog({ productName, value, onClose, onSave }: { productName?: string; value?: Wearing | null; onClose: () => void; onSave: (wearing: Wearing | null) => void | Promise<void> }) {
  const [text, setText] = useState<Record<string, string>>(() => {
    const start: Record<string, string> = { note: value?.note || "" };
    for (const side of ["right", "left"] as const) for (const f of WEARING_EYE_FIELDS) start[`${side}.${f.key}`] = value?.[side]?.[f.key] ? String(value[side]![f.key]) : "";
    for (const f of WEARING_FRAME_FIELDS) start[f.key] = value?.[f.key] ? String(value[f.key]) : "";
    return start;
  });
  const [saving, setSaving] = useState(false);
  const set = (key: string, v: string) => setText((t) => ({ ...t, [key]: v }));
  const box = (key: string, label: string, max: number) => (
    <Input id={`wearing-${key.replace(".", "-")}`} type="number" inputMode="decimal" step="0.5" min={0} max={max} aria-label={label} value={text[key]} onChange={(e) => set(key, e.target.value)} />
  );

  const save = async () => {
    const number = (key: string) => (text[key].trim() === "" ? null : Number(text[key]));
    const side = (name: "right" | "left") => Object.fromEntries(WEARING_EYE_FIELDS.map((f) => [f.key, number(`${name}.${f.key}`)]));
    const parsed = wearingSchema.safeParse({ right: side("right"), left: side("left"), ...Object.fromEntries(WEARING_FRAME_FIELDS.map((f) => [f.key, number(f.key)])), note: text.note });
    if (!parsed.success) { toast.error(parsed.error.issues[0]?.message || "Check the measurements"); return; }
    setSaving(true);
    try { await onSave(tidyWearing(parsed.data)); } finally { setSaving(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Frame fitting measurements</DialogTitle>
          <DialogDescription>{productName ? `${productName}. ` : ""}Measured with the frame on the customer. Fill in what the lab needs; it is printed on the order form.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-[2.5rem_repeat(3,minmax(0,1fr))] items-center gap-2 text-sm">
          <span />
          {WEARING_EYE_FIELDS.map((f) => <span key={f.key} className="text-xs text-muted-foreground">{f.label} ({f.unit})</span>)}
          {(["right", "left"] as const).map((side) => [
            <span key={side} className="font-medium">{side === "right" ? "R" : "L"}</span>,
            ...WEARING_EYE_FIELDS.map((f) => <div key={`${side}.${f.key}`}>{box(`${side}.${f.key}`, `${side === "right" ? "Right" : "Left"} ${f.label}`, f.max)}</div>),
          ])}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {WEARING_FRAME_FIELDS.map((f) => <div key={f.key} className="space-y-1"><Label htmlFor={`wearing-${f.key}`} className="text-xs text-muted-foreground">{f.label} ({f.unit})</Label>{box(f.key, f.label, f.max)}</div>)}
        </div>
        <div className="space-y-1"><Label htmlFor="wearing-note" className="text-xs text-muted-foreground">Note for the lab</Label><Input id="wearing-note" maxLength={200} value={text.note} onChange={(e) => set("note", e.target.value)} /></div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button id="wearing-save" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
