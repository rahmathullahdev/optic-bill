"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Building2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VendorService, ApiVendor } from "@/services/vendor.service";
import { INDIAN_STATES } from "@/lib/india-states";

interface VendorQuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (vendor: ApiVendor) => void;
}

const EMPTY = { name: "", contactPerson: "", phone: "", email: "", gstNumber: "", state: "", address: "" };

/** Add a supplier without leaving the purchase screen. */
export function VendorQuickAddDialog({ open, onOpenChange, onCreated }: VendorQuickAddDialogProps) {
  const [form, setForm] = useState(EMPTY);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof EMPTY, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const handleSave = async () => {
    if (!form.name.trim()) return setError("Company name is required.");
    const gst = form.gstNumber.trim().toUpperCase();
    if (gst && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gst)) return setError("GST number must be 15 characters (e.g. 33ABCDE1234F1Z5).");
    setIsSaving(true);
    setError(null);
    try {
      const vendor = await VendorService.createVendor({
        name: form.name.trim(),
        contactPerson: form.contactPerson.trim() || undefined,
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
        gstNumber: gst || undefined,
        state: form.state || undefined,
        address: form.address.trim() || undefined,
      });
      toast.success(`Supplier ${vendor.name} added`);
      onCreated(vendor);
      setForm(EMPTY);
      onOpenChange(false);
    } catch (err: any) {
      setError(err?.message || "Failed to add supplier");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setForm(EMPTY);
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Add supplier
          </DialogTitle>
          <DialogDescription>Saved under Vendors and selected for this purchase.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="vendor-quick-name">
              Company name <span className="text-destructive">*</span>
            </Label>
            <Input id="vendor-quick-name" autoFocus value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Essilor Distributors" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vendor-quick-contact">Contact name</Label>
            <Input id="vendor-quick-contact" value={form.contactPerson} onChange={(e) => set("contactPerson", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vendor-quick-phone">Contact number</Label>
            <Input id="vendor-quick-phone" inputMode="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vendor-quick-gst">GST number</Label>
            <Input id="vendor-quick-gst" className="uppercase" maxLength={15} value={form.gstNumber} onChange={(e) => set("gstNumber", e.target.value)} placeholder="15-character GSTIN" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vendor-quick-state">State</Label>
            <Input id="vendor-quick-state" list="vendor-quick-state-list" value={form.state} onChange={(e) => set("state", e.target.value)} placeholder="Type or pick a state" autoComplete="off" />
            <datalist id="vendor-quick-state-list">
              {INDIAN_STATES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vendor-quick-email">Email</Label>
            <Input id="vendor-quick-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="vendor-quick-address">Address</Label>
            <Input id="vendor-quick-address" value={form.address} onChange={(e) => set("address", e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="button" id="vendor-quick-save" onClick={handleSave} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save supplier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
