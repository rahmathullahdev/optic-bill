"use client";

import { useEffect, useState } from "react";
import { Check, User } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { GENDERS, ageFromDob } from "@/components/customers/WalkInCustomerFields";
import { CustomerService } from "@/services/customer.service";
import { AppointmentService, PatientRow } from "@/services/appointment.service";
import { ApiCustomer } from "@/types/customer";

const EMPTY = { name: "", phone: "", email: "", gender: "", dob: "", age: "" };

interface PatientDialogProps {
  open: boolean;
  /** Null to add a patient. */
  patient: PatientRow | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

/** Adds a family member under a customer, or corrects one everywhere their name appears. */
export function PatientDialog({ open, patient, onOpenChange, onSaved }: PatientDialogProps) {
  const [customer, setCustomer] = useState<ApiCustomer | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof EMPTY, value: string) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    if (!open) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (!alive) return;
      setCustomer(null);
      setForm(patient ? {
        name: patient.patientName, phone: patient.phone || "", email: patient.email || "", gender: patient.gender || "",
        dob: patient.dateOfBirth ? patient.dateOfBirth.split("T")[0] : "", age: patient.ageYears != null ? String(patient.ageYears) : "",
      } : EMPTY);
    });
    return () => { alive = false; };
  }, [open, patient]);

  const save = async () => {
    const customerId = patient?.customerId || customer?.id;
    if (!customerId) return toast.error("Select the customer this patient belongs to");
    if (form.name.trim().length < 2) return toast.error("Enter the patient name");
    setSaving(true);
    try {
      await AppointmentService.savePatient({
        customerId: String(customerId), patientName: form.name.trim(), phone: form.phone.trim(), email: form.email.trim(),
        gender: form.gender || null, dateOfBirth: form.dob || null, ageYears: form.dob || !form.age ? null : Number(form.age),
      }, patient?.patientName);
      toast.success(patient ? "Patient updated" : "Patient added");
      onSaved();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not save the patient");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{patient ? `Edit ${patient.patientName}` : "Add Patient"}</DialogTitle>
          <DialogDescription>
            {patient ? `Under ${patient.customerName || "this customer"}. Their past prescriptions are corrected too.` : "A family member tested under a customer's account. Customers themselves are already patients."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {!patient && (
            <div className="space-y-1.5">
              <Label>Customer</Label>
              <SearchPicker<ApiCustomer>
                id="patient-customer"
                value={customer?.id}
                selectedLabel={customer ? `${customer.fullName}, ${customer.phone}` : undefined}
                placeholder="Search by name or mobile"
                icon={<User className="h-4 w-4 shrink-0 text-muted-foreground" />}
                searchPlaceholder="Name, phone..."
                emptyText="No customers found."
                load={(search) => CustomerService.getCustomers(search, 30)}
                getKey={(c) => String(c.id)}
                onSelect={(c) => setCustomer(c)}
                contentClassName="w-[320px] sm:w-[440px]"
                renderItem={(c, selected) => (
                  <>
                    <div className="flex flex-col">
                      <span className="font-medium">{c.fullName}</span>
                      <span className="text-xs text-muted-foreground">{c.phone}</span>
                    </div>
                    <Check className={cn("ml-auto h-4 w-4 shrink-0", selected ? "opacity-100" : "opacity-0")} />
                  </>
                )}
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="pt-name">Patient name</Label><Input id="pt-name" value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="pt-phone">Mobile</Label><Input id="pt-phone" inputMode="tel" placeholder="If different" value={form.phone} onChange={(e) => set("phone", e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="pt-dob">Date of birth</Label><Input id="pt-dob" type="date" value={form.dob} onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value, age: e.target.value ? ageFromDob(e.target.value) : f.age }))} /></div>
            <div className="space-y-1.5"><Label htmlFor="pt-age">Age</Label><Input id="pt-age" type="number" min={0} max={120} disabled={!!form.dob} value={form.age} onChange={(e) => set("age", e.target.value)} /></div>
            <div className="space-y-1.5 col-span-2"><Label htmlFor="pt-email">Email</Label><Input id="pt-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
          </div>
          <RadioGroup value={form.gender} onValueChange={(v) => set("gender", String(v || ""))} className="flex gap-6">
            {GENDERS.map((g) => <label key={g} className="flex cursor-pointer items-center gap-2 text-sm"><RadioGroupItem value={g} />{g}</label>)}
          </RadioGroup>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button id="patient-save" onClick={save} disabled={saving}>{saving ? "Saving..." : "Save Patient"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
