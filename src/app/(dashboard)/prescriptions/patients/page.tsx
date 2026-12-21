"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { Download, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/EmptyState";
import { StockPagination } from "@/components/inventory/StockPagination";
import { AppointmentService, PatientRow } from "@/services/appointment.service";
import { PatientDialog } from "@/components/prescriptions/PatientDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { exportToXLSX } from "@/lib/export";
import { useAuth } from "@/lib/auth-context";

function ageOf(row: PatientRow): string {
  if (row.dateOfBirth) {
    const dob = new Date(row.dateOfBirth);
    if (!Number.isNaN(dob.getTime())) {
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      if (now < new Date(now.getFullYear(), dob.getMonth(), dob.getDate())) age -= 1;
      return `${age}`;
    }
  }
  return row.ageYears != null ? `${row.ageYears}` : "—";
}

const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-IN") : "");

export default function PatientsPage() {
  const [rows, setRows] = useState<PatientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { user } = useAuth();
  const [dialog, setDialog] = useState<{ open: boolean; patient: PatientRow | null }>({ open: false, patient: null });
  const [removing, setRemoving] = useState<PatientRow | null>(null);

  const load = useCallback(() => AppointmentService.patients()
    .then(setRows)
    .catch((e) => { toast.error(e?.message || "Could not load patients"); })
    .finally(() => setLoading(false)), []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const remove = async () => {
    if (!removing?.patientId) return;
    try {
      await AppointmentService.removePatient(removing.patientId);
      toast.success(`${removing.patientName} removed`);
      setRemoving(null);
      load();
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not remove the patient");
    }
  };


  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => [r.patientName, r.customerName, r.phone, r.email, r.lastPrescriptionNumber].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [rows, search]);

  const exportExcel = () => exportToXLSX(
    filtered.map((r) => ({ ...r, customerName: r.customerName || r.patientName, age: ageOf(r) === "—" ? "" : ageOf(r), dob: day(r.dateOfBirth), created: day(r.createdAt), last: day(r.lastVisit) })),
    [
      { header: "Customer", key: "customerName" }, { header: "Patient", key: "patientName" }, { header: "Mobile", key: "phone" }, { header: "Email", key: "email" },
      { header: "Gender", key: "gender" }, { header: "Age", key: "age" }, { header: "Date of birth", key: "dob" }, { header: "Created", key: "created" },
      { header: "Visits", key: "prescriptionCount" }, { header: "Last visit", key: "last" }, { header: "Last Rx", key: "lastPrescriptionNumber" }, { header: "Doctor", key: "lastDoctor" },
    ],
    "patients",
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <PageContainer title="Patients" description="Everyone with a prescription, and family members saved ahead of their first visit.">
      <ProductHeader title="Patient Database">
        <Button variant="outline" onClick={exportExcel} disabled={!filtered.length}><Download className="mr-2 h-4 w-4" />Excel</Button>
        <Button variant="outline" asChild>
          <Link href="/prescriptions/new">New Prescription</Link>
        </Button>
        <Button id="patient-add" onClick={() => setDialog({ open: true, patient: null })}><Plus className="mr-2 h-4 w-4" />Add Patient</Button>
      </ProductHeader>

      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          id="patients-search"
          placeholder="Search by name, mobile or Rx number"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="pl-8"
        />
      </div>

      {loading ? (
        <div className="flex justify-center p-8 text-muted-foreground">Loading patients...</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={rows.length === 0 ? "No patients yet" : "No patients match"}
          description={rows.length === 0 ? "Add a patient, or save a prescription and they appear here." : "Try another name or mobile number."}
        />
      ) : (
        <div className="space-y-4">
          <div className="rounded-md border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Mobile</TableHead>
                  <TableHead>Age / Gender</TableHead>
                  <TableHead className="text-center">Visits</TableHead>
                  <TableHead>First visit</TableHead>
                  <TableHead>Last visit</TableHead>
                  <TableHead>Last Rx</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((r) => (
                  <TableRow key={r.key} data-testid="patient-row">
                    <TableCell className="min-w-40 whitespace-normal">
                      <div className="font-medium">{r.patientName}</div>
                      {r.customerName && r.customerName !== r.patientName && (
                        <div className="text-xs text-muted-foreground">Account: {r.customerName}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-sm"><div className="font-mono">{r.phone || "—"}</div>{r.email && <div className="text-xs text-muted-foreground">{r.email}</div>}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {ageOf(r)}{r.gender ? ` / ${r.gender}` : ""}
                      {r.dateOfBirth && <div className="text-xs">Born {day(r.dateOfBirth)}</div>}
                    </TableCell>
                    <TableCell className="text-center"><Badge variant="secondary">{r.prescriptionCount}</Badge></TableCell>
                    <TableCell className="text-muted-foreground">{r.firstVisit ? new Date(r.firstVisit).toLocaleDateString() : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{r.lastVisit ? new Date(r.lastVisit).toLocaleDateString() : "—"}</TableCell>
                    <TableCell>
                      {r.lastPrescriptionId ? (
                        <RecordLink href={`/prescriptions/${r.lastPrescriptionId}`} className="text-primary hover:underline font-mono text-sm">
                          {r.lastPrescriptionNumber || "View"}
                        </RecordLink>
                      ) : <span className="text-muted-foreground">None yet</span>}
                      {r.lastDoctor && <div className="text-xs text-muted-foreground">{r.lastDoctor}</div>}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-1 max-w-44 ml-auto 2xl:max-w-none">
                        {r.customerId && (
                          <Button size="sm" variant="ghost" asChild>
                            <RecordLink href={`/customers/${r.customerId}`}>Profile</RecordLink>
                          </Button>
                        )}
                        {r.self && r.customerId && <Button size="sm" variant="ghost" asChild><RecordLink href={`/customers/${r.customerId}/edit`}>Edit</RecordLink></Button>}
                        {!r.self && r.customerId && <Button size="sm" variant="ghost" onClick={() => setDialog({ open: true, patient: r })}>Edit</Button>}
                        {r.patientId && r.prescriptionCount === 0 && user?.role === "ADMIN" && (
                          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setRemoving(r)}>Delete</Button>
                        )}
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`/prescriptions/new${r.customerId ? `?customerId=${encodeURIComponent(r.customerId)}${r.self ? "" : `&patient=${encodeURIComponent(r.patientName)}`}` : ""}`}>New Rx</Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {filtered.length > pageSize && (
            <StockPagination
              currentPage={safePage}
              totalPages={totalPages}
              pageSize={pageSize}
              totalItems={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
            />
          )}
        </div>
      )}

      <PatientDialog open={dialog.open} patient={dialog.patient} onOpenChange={(open) => setDialog((d) => ({ ...d, open }))} onSaved={load} />
      <AlertDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.patientName}?</AlertDialogTitle>
            <AlertDialogDescription>They have no prescriptions, so nothing else is affected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={(e: React.MouseEvent) => { e.preventDefault(); remove(); }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageContainer>
  );
}
