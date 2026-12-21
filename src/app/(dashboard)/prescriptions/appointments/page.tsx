"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { ArrowDownUp, CalendarDays, ChevronLeft, ChevronRight, Download, MessageCircle, Plus, Search, Stethoscope } from "lucide-react";
import { exportToXLSX } from "@/lib/export";
import { appointmentMessage, whatsappLink } from "@/lib/whatsapp";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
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

type Span = "day" | "week" | "month" | "custom" | "all";
const SPANS: { value: Span; label: string }[] = [
  { value: "day", label: "One day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "custom", label: "Custom dates" },
  { value: "all", label: "All dates" },
];

/** First and last day on screen; weeks run Monday to Sunday. */
function spanDays(span: Span, day: string, to: string): [string, string] | null {
  if (span === "all") return null;
  if (span === "day") return [day, day];
  if (span === "custom") return day <= to ? [day, to] : [to, day];
  const d = new Date(`${day}T12:00:00`);
  if (span === "week") {
    const monday = shiftDate(day, -((d.getDay() + 6) % 7));
    return [monday, shiftDate(monday, 6)];
  }
  return [isoDate(new Date(d.getFullYear(), d.getMonth(), 1, 12)), isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12))];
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
  const [editing, setEditing] = useState<ApiAppointment | null>(null);
  const [span, setSpan] = useState<Span>("day");
  const [toDay, setToDay] = useState(() => isoDate(new Date()));
  const [search, setSearch] = useState("");
  const [newestFirst, setNewestFirst] = useState(false);
  const debouncedSearch = useDebounce(search.trim(), 300);
  const { data: settingsRes } = useFetch<{ data: { businessName?: string; phone?: string } }>("/settings");
  // A search looks through every date: the caller rarely knows which day was booked.
  const range = useMemo(() => (debouncedSearch ? null : spanDays(span, day, toDay)), [debouncedSearch, span, day, toDay]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await AppointmentService.list({
        from: range ? new Date(`${range[0]}T00:00:00`).toISOString() : undefined,
        to: range ? new Date(`${range[1]}T23:59:59.999`).toISOString() : undefined,
        status: status === "all" ? undefined : status,
        search: debouncedSearch || undefined,
      }));
    } catch (e: any) {
      toast.error(e?.message || "Could not load appointments");
    } finally {
      setLoading(false);
    }
  }, [range, status, debouncedSearch]);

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

  const step = (by: number) => setDay((d) => {
    if (span === "week") return shiftDate(d, 7 * by);
    if (span === "month") { const m = new Date(`${d}T12:00:00`); return isoDate(new Date(m.getFullYear(), m.getMonth() + by, 1, 12)); }
    return shiftDate(d, by);
  });
  const shown = newestFirst ? [...rows].reverse() : rows;
  const manyDays = !range || range[0] !== range[1];

  const remind = (r: ApiAppointment) => {
    const link = whatsappLink(r.customerPhone, appointmentMessage(r, settingsRes?.data));
    if (link) window.open(link, "_blank", "noopener");
    else toast.error("This patient has no mobile number");
  };

  const exportExcel = () => exportToXLSX(
    shown.map((r) => ({
      ...r, when: new Date(r.scheduledAt).toLocaleString("en-IN"), purpose: purposeLabel(r.purpose),
      status: APPOINTMENT_STATUSES.find((s) => s.value === r.status)?.label || r.status,
      moved: r.rescheduledFrom ? new Date(r.rescheduledFrom).toLocaleString("en-IN") : "",
    })),
    [
      { header: "Appointment No", key: "appointmentNumber" }, { header: "Date and time", key: "when" }, { header: "Name", key: "customerName" }, { header: "Mobile", key: "customerPhone" },
      { header: "Purpose", key: "purpose" }, { header: "Doctor", key: "doctorName" }, { header: "Registration No", key: "doctorRegistrationNumber" },
      { header: "Status", key: "status" }, { header: "Moved from", key: "moved" }, { header: "Notes", key: "notes" },
    ],
    "appointments",
  );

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
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="appt-search" placeholder="Appointment no, name, mobile or doctor" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
        </div>
        <Select value={span} onValueChange={(v) => setSpan((v as Span) || "day")}>
          <SelectTrigger id="appt-span" className="w-[140px]"><SelectValue>{SPANS.find((s) => s.value === span)?.label}</SelectValue></SelectTrigger>
          <SelectContent>{SPANS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
        </Select>
        {span !== "all" && <>
        <Button variant="outline" size="icon" aria-label="Previous" disabled={span === "custom"} onClick={() => step(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Input id="appt-day" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-[170px]" />
        {span === "custom" && <><span className="text-sm text-muted-foreground">to</span><Input id="appt-to" type="date" value={toDay} onChange={(e) => e.target.value && setToDay(e.target.value)} className="w-[170px]" /></>}
        <Button variant="outline" size="icon" aria-label="Next" disabled={span === "custom"} onClick={() => step(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        </>}
        <Button variant="ghost" size="sm" onClick={() => setDay(isoDate(new Date()))}>Today</Button>
        <Select value={status} onValueChange={(v) => setStatus(v || "all")}>
          <SelectTrigger id="appt-status-filter" className="w-[160px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {APPOINTMENT_STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={() => setNewestFirst((v) => !v)}><ArrowDownUp className="mr-2 h-4 w-4" />{newestFirst ? "Latest first" : "Earliest first"}</Button>
        <Button variant="outline" size="sm" id="appt-export" onClick={exportExcel} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Excel</Button>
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
          title={debouncedSearch ? "No appointments match" : manyDays ? "No appointments in these dates" : "No appointments on this day"}
          description={debouncedSearch ? "Try another name, number or doctor." : "Book the first one, or look at other dates."}
          actionLabel="New Appointment"
          onAction={() => setDialogOpen(true)}
        />
      ) : (
        <div className="rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[110px]">{manyDays ? "Date" : "Time"}</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Purpose</TableHead>
                <TableHead>Doctor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => {
                const busy = busyId === r.id;
                const closed = r.status === "COMPLETED" || r.status === "CANCELLED" || r.status === "NO_SHOW";
                return (
                  <TableRow key={r.id} data-testid="appt-row">
                    <TableCell className="font-medium">
                      {manyDays && <div>{new Date(r.scheduledAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>}
                      {new Date(r.scheduledAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {r.customerId ? <RecordLink href={`/customers/${r.customerId}`} className="hover:underline">{r.customerName}</RecordLink> : r.customerName}
                      </div>
                      <div className="text-xs text-muted-foreground">{r.customerPhone || "—"} · {r.appointmentNumber}</div>
                      {r.notes && <div className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{r.notes}</div>}
                    </TableCell>
                    <TableCell>{purposeLabel(r.purpose)}</TableCell>
                    <TableCell className="text-muted-foreground">{r.doctorName || "—"}{r.doctorRegistrationNumber && <div className="text-xs">Reg. {r.doctorRegistrationNumber}</div>}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={STATUS_STYLE[r.status] || ""}>
                        {APPOINTMENT_STATUSES.find((s) => s.value === r.status)?.label || r.status}
                      </Badge>
                      {r.rescheduledFrom && <div className="mt-1 text-xs text-muted-foreground">Moved from {new Date(r.rescheduledFrom).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</div>}
                      {!r.rescheduledFrom && r.editedAt && <div className="mt-1 text-xs text-muted-foreground">Edited</div>}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1 flex-wrap">
                        {r.status !== "COMPLETED" && (
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(r)}>Edit / Move</Button>
                        )}
                        {r.status === "SCHEDULED" && (
                          <Button size="sm" variant="ghost" aria-label="Remind on WhatsApp" title="Remind on WhatsApp" onClick={() => remind(r)}><MessageCircle className="h-4 w-4" /></Button>
                        )}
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
        open={dialogOpen || !!editing}
        appointment={editing}
        onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditing(null); }}
        defaultDate={day}
        onCreated={(a) => {
          const on = isoDate(new Date(a.scheduledAt));
          if (editing || !range || (on >= range[0] && on <= range[1])) {
            load();
          } else {
            setDay(isoDate(new Date(a.scheduledAt)));
          }
        }}
      />
    </PageContainer>
  );
}
