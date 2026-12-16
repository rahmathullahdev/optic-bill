"use client";

import { useEffect, useState } from "react";
import { useFetch } from "@/hooks/useApi";
import { Check, User } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { CustomerService } from "@/services/customer.service";
import { ApiCustomer } from "@/types/customer";
import { ApiAppointment, AppointmentService, APPOINTMENT_PURPOSES } from "@/services/appointment.service";

interface NewAppointmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate: string; // YYYY-MM-DD
  onCreated: (appointment: ApiAppointment) => void;
  /** Set to change or move an existing appointment instead of booking one. */
  appointment?: ApiAppointment | null;
}

const pad = (n: number) => String(n).padStart(2, "0");

function defaultTime(): string {
  const d = new Date();
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Books an appointment for an existing customer or a new one typed inline, or edits a booked one. */
export function NewAppointmentDialog({ open, onOpenChange, defaultDate, onCreated, appointment }: NewAppointmentDialogProps) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [customer, setCustomer] = useState<ApiCustomer | null>(null);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState(defaultTime);
  const [purpose, setPurpose] = useState("EYE_TEST");
  const [doctorName, setDoctorName] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: doctorsRes } = useFetch<{ data: { id: string; name: string; registrationNumber?: string | null }[] }>("/doctors");
  const doctors = doctorsRes?.data || [];

  // Start from the booked visit each time the dialog opens, or from the day on screen.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    Promise.resolve().then(() => {
      if (!alive) return;
      const at = appointment ? new Date(appointment.scheduledAt) : null;
      setDate(at ? `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}` : defaultDate);
      setTime(at ? `${pad(at.getHours())}:${pad(at.getMinutes())}` : defaultTime());
      setPurpose(appointment?.purpose || "EYE_TEST");
      setDoctorName(appointment?.doctorName || "");
      setNotes(appointment?.notes || "");
    });
    return () => { alive = false; };
  }, [open, appointment, defaultDate]);

  const reset = () => {
    setCustomer(null);
    setNewName("");
    setNewPhone("");
    setNotes("");
    setDate(defaultDate);
    setTime(defaultTime());
  };

  const save = async () => {
    if (!date || !time) return toast.error("Pick a date and time");
    const doctor = doctors.find((d) => d.name.toLowerCase() === doctorName.trim().toLowerCase());
    const scheduledAt = new Date(`${date}T${time}:00`).toISOString();
    if (appointment) {
      setSaving(true);
      try {
        const updated = await AppointmentService.update(appointment.id, {
          scheduledAt, purpose, doctorName: doctorName.trim(), doctorRegistrationNumber: doctor?.registrationNumber || "", notes: notes.trim(),
        });
        toast.success(updated.scheduledAt !== appointment.scheduledAt ? `${appointment.appointmentNumber} moved to the new time` : `${appointment.appointmentNumber} updated`);
        onCreated(updated);
        onOpenChange(false);
      } catch (e: any) {
        toast.error(e?.data?.message || e?.message || "Could not update appointment");
      } finally {
        setSaving(false);
      }
      return;
    }
    if (mode === "existing" && !customer) return toast.error("Select a customer");
    if (mode === "new" && (!newName.trim() || newPhone.replace(/\D/g, "").length < 6)) {
      return toast.error("Enter the patient name and a valid mobile number");
    }
    setSaving(true);
    try {
      const created = await AppointmentService.create({
        customerId: mode === "existing" ? customer!.id : undefined,
        customer: mode === "new" ? { fullName: newName.trim(), phone: newPhone.trim() } : undefined,
        scheduledAt,
        purpose,
        doctorName: doctorName.trim() || undefined,
        doctorRegistrationNumber: doctor?.registrationNumber || undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(`Appointment ${created.appointmentNumber} booked`);
      onCreated(created);
      reset();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not book appointment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{appointment ? `Edit or reschedule ${appointment.appointmentNumber}` : "New Appointment"}</DialogTitle>
          <DialogDescription>{appointment ? `${appointment.customerName}${appointment.customerPhone ? `, ${appointment.customerPhone}` : ""}` : "Book an eye test or visit. A new patient is added to customers automatically."}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {!appointment && <RadioGroup value={mode} onValueChange={(v) => setMode((v as "existing" | "new") || "existing")} className="flex gap-6">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <RadioGroupItem value="existing" id="appt-mode-existing" /> Existing customer
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <RadioGroupItem value="new" id="appt-mode-new" /> New patient
            </label>
          </RadioGroup>}

          {appointment ? null : mode === "existing" ? (
            <div className="space-y-1.5">
              <Label>Customer</Label>
              <SearchPicker<ApiCustomer>
                id="appt-customer"
                value={customer?.id}
                selectedLabel={customer ? `${customer.fullName} · ${customer.phone}` : undefined}
                placeholder="Search by name or mobile"
                icon={<User className="h-4 w-4 shrink-0 text-muted-foreground" />}
                searchPlaceholder="Name, phone..."
                emptyText="No customers found. Switch to New patient."
                load={(search) => CustomerService.getCustomers(search, 30)}
                getKey={(c) => String(c.id)}
                onSelect={(c) => setCustomer(c)}
                contentClassName="w-[320px] sm:w-[440px]"
                renderItem={(c, selected) => (
                  <>
                    <div className="flex flex-col">
                      <span className="font-medium">{c.fullName}</span>
                      <span className="text-xs text-muted-foreground">{c.phone || c.email || "No contact info"}</span>
                    </div>
                    <Check className={cn("ml-auto h-4 w-4 shrink-0", selected ? "opacity-100" : "opacity-0")} />
                  </>
                )}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="appt-new-name">Patient name</Label>
                <Input id="appt-new-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full name" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="appt-new-phone">Mobile</Label>
                <Input id="appt-new-phone" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="10-digit mobile" inputMode="tel" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="appt-date">Date</Label>
              <Input id="appt-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="appt-time">Time</Label>
              <Input id="appt-time" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Purpose</Label>
              <Select value={purpose} onValueChange={(v) => setPurpose(v || "EYE_TEST")}>
                <SelectTrigger id="appt-purpose" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {APPOINTMENT_PURPOSES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="appt-doctor">Doctor / Optometrist</Label>
              <Input id="appt-doctor" list="appt-doctor-list" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="Pick or type a name" />
              <datalist id="appt-doctor-list">{doctors.map((d) => <option key={d.id} value={d.name}>{d.registrationNumber ? `Reg. ${d.registrationNumber}` : ""}</option>)}</datalist>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="appt-notes">Notes</Label>
            <Textarea id="appt-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Complaint, reminder, anything useful" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button id="appt-save" onClick={save} disabled={saving}>{saving ? "Saving..." : appointment ? "Save Changes" : "Book Appointment"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
