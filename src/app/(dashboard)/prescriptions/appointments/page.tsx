"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/EmptyState";
import { NewAppointmentDialog } from "@/components/prescriptions/NewAppointmentDialog";
import { ApiAppointment, AppointmentService, AppointmentStatus, APPOINTMENT_PURPOSES, APPOINTMENT_STATUSES } from "@/services/appointment.service";

function isoDate(d: Date): string {
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

function shiftDate(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + by);
  return isoDate(d);
}

const STATUS_STYLE: Record<AppointmentStatus, string> = {
  SCHEDULED: "bg-blue-100 text-blue-800 border-blue-200",
  ARRIVED: "bg-amber-100 text-amber-800 border-amber-200",
  COMPLETED: "bg-green-100 text-green-800 border-green-200",
  CANCELLED: "bg-muted text-muted-foreground",
  NO_SHOW: "bg-red-100 text-red-800 border-red-200",
};

export default function AppointmentsPage() {
  const [day, setDay] = useState(() => isoDate(new Date()));
  const [status, setStatus] = useState("all");
  const [rows, setRows] = useState<ApiAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await AppointmentService.list({ date: day, status: status === "all" ? undefined : status }));
    } catch (e: any) {
      toast.error(e?.message || "Could not load appointments");
    } finally {
      setLoading(false);
    }
  }, [day, status]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => { if (!cancelled) setLoading(true); }).then(load);
    return () => { cancelled = true; };
  }, [load]);

  const setRowStatus = async (row: ApiAppointment, next: AppointmentStatus) => {
    setBusyId(row.id);
    try {
      const updated = await AppointmentService.update(row.id, { status: next });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...updated } : r)));
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Update failed");
    } finally {
      setBusyId(null);
    }
  };

  const purposeLabel = (p: string) => APPOINTMENT_PURPOSES.find((x) => x.value === p)?.label || p;
  const counts = APPOINTMENT_STATUSES.map((s) => ({ ...s, n: rows.filter((r) => r.status === s.value).length }));

  return (
    <PageContainer title="Appointments" description="Book eye-test visits and track who has arrived, been seen or missed the slot.">
      <ProductHeader title="Appointment Book">
        <Button id="appt-new" onClick={() => setDialogOpen(true)}>
          <Plus className="mr-2 h-4 w-4" /> New Appointment
        </Button>
      </ProductHeader>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => setDay((d) => shiftDate(d, -1))}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Input id="appt-day" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-[170px]" />
        <Button variant="outline" size="icon" aria-label="Next day" onClick={() => setDay((d) => shiftDate(d, 1))}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDay(isoDate(new Date()))}>Today</Button>
        <Select value={status} onValueChange={(v) => setStatus(v || "all")}>
          <SelectTrigger id="appt-status-filter" className="w-[160px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {APPOINTMENT_STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="ml-auto flex flex-wrap gap-1.5 text-xs">
          {counts.filter((c) => c.n > 0).map((c) => (
            <Badge key={c.value} variant="outline" className={STATUS_STYLE[c.value]}>{c.label}: {c.n}</Badge>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center p-8 text-muted-foreground">Loading appointments...</div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No appointments on this day"
          description="Book the first one, or move to another day."
          actionLabel="New Appointment"
          onAction={() => setDialogOpen(true)}
        />
      ) : (
        <div className="rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[90px]">Time</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Purpose</TableHead>
                <TableHead>Doctor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const busy = busyId === r.id;
                const closed = r.status === "COMPLETED" || r.status === "CANCELLED" || r.status === "NO_SHOW";
                return (
                  <TableRow key={r.id} data-testid="appt-row">
                    <TableCell className="font-medium">
                      {new Date(r.scheduledAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {r.customerId ? <Link href={`/customers/${r.customerId}`} className="hover:underline">{r.customerName}</Link> : r.customerName}
                      </div>
                      <div className="text-xs text-muted-foreground">{r.customerPhone || "—"} · {r.appointmentNumber}</div>
                      {r.notes && <div className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{r.notes}</div>}
                    </TableCell>
                    <TableCell>{purposeLabel(r.purpose)}</TableCell>
                    <TableCell className="text-muted-foreground">{r.doctorName || "—"}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={STATUS_STYLE[r.status] || ""}>
                        {APPOINTMENT_STATUSES.find((s) => s.value === r.status)?.label || r.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1 flex-wrap">
                        {r.status === "SCHEDULED" && (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => setRowStatus(r, "ARRIVED")}>Arrived</Button>
                        )}
                        {!closed && (
                          <Button size="sm" variant="outline" asChild>
                            <Link href={`/prescriptions/new${r.customerId ? `?customerId=${encodeURIComponent(r.customerId)}` : ""}`}>
                              <Stethoscope className="mr-1 h-3.5 w-3.5" /> Rx
                            </Link>
                          </Button>
                        )}
                        {!closed && (
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => setRowStatus(r, "COMPLETED")}>Done</Button>
                        )}
                        {r.status === "SCHEDULED" && (
                          <>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRowStatus(r, "NO_SHOW")}>No show</Button>
                            <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => setRowStatus(r, "CANCELLED")}>Cancel</Button>
                          </>
                        )}
                        {closed && r.status !== "COMPLETED" && (
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRowStatus(r, "SCHEDULED")}>Reopen</Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <NewAppointmentDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultDate={day}
        onCreated={(a) => {
          if (isoDate(new Date(a.scheduledAt)) === day) {
            setRows((prev) => [...prev, a].sort((x, y) => x.scheduledAt.localeCompare(y.scheduledAt)));
          } else {
            setDay(isoDate(new Date(a.scheduledAt)));
          }
        }}
      />
    </PageContainer>
  );
}
