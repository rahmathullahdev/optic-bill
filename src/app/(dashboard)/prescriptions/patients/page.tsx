"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, Users } from "lucide-react";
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

export default function PatientsPage() {
  const [rows, setRows] = useState<PatientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    AppointmentService.patients()
      .then(setRows)
      .catch((e) => toast.error(e?.message || "Could not load patients"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => [r.patientName, r.customerName, r.phone, r.lastPrescriptionNumber].some((v) => String(v || "").toLowerCase().includes(q)));
  }, [rows, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <PageContainer title="Patients" description="Everyone with a prescription on record, with their visit history.">
      <ProductHeader title="Patient Database">
        <Button asChild>
          <Link href="/prescriptions/new">New Prescription</Link>
        </Button>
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
          description={rows.length === 0 ? "Patients appear here once a prescription is saved." : "Try another name or mobile number."}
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
                    <TableCell>
                      <div className="font-medium">{r.patientName}</div>
                      {r.customerName && r.customerName !== r.patientName && (
                        <div className="text-xs text-muted-foreground">Account: {r.customerName}</div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-sm">{r.phone || "—"}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {ageOf(r)}{r.gender ? ` / ${r.gender}` : ""}
                    </TableCell>
                    <TableCell className="text-center"><Badge variant="secondary">{r.prescriptionCount}</Badge></TableCell>
                    <TableCell className="text-muted-foreground">{r.firstVisit ? new Date(r.firstVisit).toLocaleDateString() : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{r.lastVisit ? new Date(r.lastVisit).toLocaleDateString() : "—"}</TableCell>
                    <TableCell>
                      <Link href={`/prescriptions/${r.lastPrescriptionId}`} className="text-primary hover:underline font-mono text-sm">
                        {r.lastPrescriptionNumber || "View"}
                      </Link>
                      {r.lastDoctor && <div className="text-xs text-muted-foreground">{r.lastDoctor}</div>}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {r.customerId && (
                          <Button size="sm" variant="ghost" asChild>
                            <Link href={`/customers/${r.customerId}`}>Profile</Link>
                          </Button>
                        )}
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`/prescriptions/new${r.customerId ? `?customerId=${encodeURIComponent(r.customerId)}` : ""}`}>New Rx</Link>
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
    </PageContainer>
  );
}
