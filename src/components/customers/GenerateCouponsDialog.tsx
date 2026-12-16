"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiMasterItem, MasterService } from "@/services/master.service";
import { OfferService } from "@/services/offer.service";

type Audience = "ANYONE" | "CUSTOMERS" | "CATEGORY" | "ALL";
const LABELS: Record<Audience, string> = {
  ANYONE: "Anyone who has the code",
  CUSTOMERS: "The selected customers",
  CATEGORY: "One customer category",
  ALL: "Every active customer",
};
const TYPES = { PERCENTAGE: "Percentage (%)", FLAT_AMOUNT: "Flat amount (₹)" } as const;
const EMPTY = { name: "", prefix: "", type: "PERCENTAGE" as keyof typeof TYPES, value: "", min: "", end: "", count: "10", category: "" };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Customers ticked in the list, if the dialog was opened from there. */
  customerIds?: string[];
  onDone?: () => void;
}

/** Makes a batch of single-use coupon codes. */
export function GenerateCouponsDialog({ open, onOpenChange, customerIds = [], onDone }: Props) {
  const picked = customerIds.length;
  const [audience, setAudience] = useState<Audience>("ANYONE");
  const [form, setForm] = useState(EMPTY);
  const [categories, setCategories] = useState<ApiMasterItem[]>([]);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof EMPTY, value: string) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    if (!open) return;
    let alive = true;
    Promise.resolve().then(() => { if (alive) setAudience(picked ? "CUSTOMERS" : "ANYONE"); });
    MasterService.list("customerCategory").then((c) => { if (alive) setCategories(c); }).catch(() => {});
    return () => { alive = false; };
  }, [open, picked]);

  const save = async () => {
    const value = Number(form.value);
    if (!form.name.trim()) return toast.error("Give the coupons a name");
    if (!(value > 0)) return toast.error("Enter the discount value");
    if (form.type === "PERCENTAGE" && value > 100) return toast.error("A percentage cannot be over 100");
    if (audience === "CATEGORY" && !form.category) return toast.error("Choose a category");
    setSaving(true);
    try {
      const res = await OfferService.generateCoupons({
        name: form.name.trim(), prefix: form.prefix.trim(), type: form.type,
        value: form.type === "FLAT_AMOUNT" ? Math.round(value * 100) : value,
        minOrderValue: Math.round((Number(form.min) || 0) * 100), endDate: form.end || null, audience,
        count: audience === "ANYONE" ? Math.floor(Number(form.count) || 1) : undefined,
        customerIds: audience === "CUSTOMERS" ? customerIds : undefined,
        category: audience === "CATEGORY" ? form.category : undefined,
      });
      toast.success(`${res.created} coupon${res.created === 1 ? "" : "s"} created`);
      setForm(EMPTY);
      onOpenChange(false);
      onDone?.();
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not create the coupons");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Generate coupons</DialogTitle>
          <DialogDescription>Each code works once. A code made for a customer works only with their mobile number.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5">
            <Label>For</Label>
            <Select value={audience} onValueChange={(v) => setAudience((v as Audience) || "ANYONE")}>
              <SelectTrigger id="gc-audience" className="w-full"><SelectValue>{audience === "CUSTOMERS" ? `${LABELS.CUSTOMERS} (${picked})` : LABELS[audience]}</SelectValue></SelectTrigger>
              <SelectContent>
                {(Object.keys(LABELS) as Audience[]).filter((a) => a !== "CUSTOMERS" || picked > 0).map((a) => <SelectItem key={a} value={a}>{LABELS[a]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {audience === "ANYONE" && <div className="col-span-2 space-y-1.5"><Label htmlFor="gc-count">How many codes</Label><Input id="gc-count" type="number" min={1} max={500} value={form.count} onChange={(e) => set("count", e.target.value)} /></div>}
          {audience === "CATEGORY" && (
            <div className="col-span-2 space-y-1.5">
              <Label>Category</Label>
              <Select value={form.category} onValueChange={(v) => set("category", v || "")}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5"><Label htmlFor="gc-name">Name</Label><Input id="gc-name" placeholder="e.g. Festival coupon" value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="gc-prefix">Code starts with</Label><Input id="gc-prefix" placeholder="Optional, e.g. EID" className="uppercase" maxLength={10} value={form.prefix} onChange={(e) => set("prefix", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} /></div>
          <div className="space-y-1.5">
            <Label>Discount type</Label>
            <Select value={form.type} onValueChange={(v) => set("type", v || "PERCENTAGE")}>
              <SelectTrigger className="w-full"><SelectValue>{TYPES[form.type]}</SelectValue></SelectTrigger>
              <SelectContent>{Object.entries(TYPES).map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="gc-value">Discount</Label><Input id="gc-value" type="number" min={0} value={form.value} onChange={(e) => set("value", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="gc-min">Minimum bill value (₹)</Label><Input id="gc-min" type="number" min={0} value={form.min} onChange={(e) => set("min", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="gc-end">Valid until</Label><Input id="gc-end" type="date" value={form.end} onChange={(e) => set("end", e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button id="gc-save" onClick={save} disabled={saving}>{saving ? "Creating..." : "Create Coupons"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
