"use client";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { PrescriptionTable } from "@/components/prescriptions/PrescriptionTable";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportToXLSX } from "@/lib/export";
import { powerSummary, primaryTest } from "@/lib/prescriptions/power";
import { PrescriptionService } from "@/services/prescription.service";
import { Prescription } from "@/types/prescription";
import { useFetch } from "@/hooks/useApi";
import { endOfDay, parseDay, startOfDay } from "@/lib/dates";
import { toast } from "sonner";

const RANGES: { value: string; label: string; months?: number }[] = [
  { value: "all", label: "All dates" },
  { value: "1m", label: "Last 1 month", months: 1 },
  { value: "3m", label: "Last 3 months", months: 3 },
  { value: "6m", label: "Last 6 months", months: 6 },
  { value: "12m", label: "Last 1 year", months: 12 },
  { value: "custom", label: "Custom dates" },
];

function fromFor(range: string): string | undefined {
  const r = RANGES.find((x) => x.value === range);
  if (!r?.months) return undefined;
  const d = new Date();
  d.setMonth(d.getMonth() - r.months);
  return d.toISOString();
}

/** Prescription database: every Rx with customer, patient, doctor and power, filterable like the reference ERP. */
export default function PrescriptionListPage() {
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [doctor, setDoctor] = useState("all");
  const [range, setRange] = useState("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const { data: doctorsRes } = useFetch<{ success: boolean; data: { id: string; name: string }[] }>("/doctors");
  const doctors = doctorsRes?.data || [];

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) setLoading(true); });
    PrescriptionService.getPrescriptions({
      limit: 1000,
      search: debounced || undefined,
      doctor: doctor === "all" ? undefined : doctor,
      from: range === "custom" ? (customFrom ? startOfDay(parseDay(customFrom)).toISOString() : undefined) : fromFor(range),
      to: range === "custom" && customTo ? endOfDay(parseDay(customTo)).toISOString() : undefined,
    })
      .then((res) => { if (active) setPrescriptions(res.data); })
      .catch((error) => {
        console.error("Failed to load prescriptions:", error);
        toast.error("Failed to load prescription records.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [debounced, doctor, range, customFrom, customTo]);

  const exportExcel = () => {
    exportToXLSX(
      prescriptions.map((p) => {
        const t = primaryTest(p.tests);
        return {
          number: p.prescriptionNumber || p.id, date: new Date(p.prescriptionDate || p.createdAt).toLocaleString("en-IN"),
          customer: p.customerName, mobile: p.customerPhone, patient: p.patientName || p.customerName, age: p.patientAge, gender: p.patientGender,
          type: p.prescriptionType === "CONTACT_LENS" ? "Contact lens" : "Eyewear",
          right: powerSummary(t?.rightEyeDv), rightAdd: t?.rightEyeAdd, left: powerSummary(t?.leftEyeDv), leftAdd: t?.leftEyeAdd, pd: t?.totalPd,
          doctor: p.doctorName, notes: p.notes,
        };
      }),
      [
        { header: "Rx No", key: "number" }, { header: "Date", key: "date" }, { header: "Customer", key: "customer" }, { header: "Mobile", key: "mobile" },
        { header: "Patient", key: "patient" }, { header: "Age", key: "age" }, { header: "Gender", key: "gender" }, { header: "Type", key: "type" },
        { header: "Right eye", key: "right" }, { header: "Right add", key: "rightAdd" }, { header: "Left eye", key: "left" }, { header: "Left add", key: "leftAdd" },
        { header: "IPD", key: "pd" }, { header: "Doctor", key: "doctor" }, { header: "Notes", key: "notes" },
      ],
      "prescriptions",
    );
  };

  return (
    <PageContainer title="Prescriptions" description="Manage patient optical prescriptions and historical records.">
      <ProductHeader
        title="All Prescriptions"
        action={{ label: "New Prescription", href: "/prescriptions/new" }}
      />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            id="rx-search"
            placeholder="Customer, mobile, patient or Rx number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={doctor} onValueChange={(v) => setDoctor(v || "all")}>
          <SelectTrigger id="rx-doctor-filter" className="w-[200px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All doctors</SelectItem>
            {doctors.map((d) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={range} onValueChange={(v) => setRange(v || "all")}>
          <SelectTrigger id="rx-range-filter" className="w-[170px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {RANGES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
          </SelectContent>
        </Select>
        {range === "custom" && (
          <>
            <Input type="date" aria-label="From date" className="w-40" value={customFrom} max={customTo || undefined} onChange={(e) => setCustomFrom(e.target.value)} />
            <span className="text-sm text-muted-foreground">to</span>
            <Input type="date" aria-label="To date" className="w-40" value={customTo} min={customFrom || undefined} onChange={(e) => setCustomTo(e.target.value)} />
          </>
        )}
        <Button variant="outline" id="rx-export" onClick={exportExcel} disabled={!prescriptions.length}><Download className="mr-2 h-4 w-4" />Excel</Button>
        <span className="ml-auto text-sm text-muted-foreground">{loading ? "Loading..." : `${prescriptions.length} record${prescriptions.length === 1 ? "" : "s"}`}</span>
      </div>

      {loading && prescriptions.length === 0 ? (
        <div className="flex justify-center p-8 text-muted-foreground">Loading prescriptions...</div>
      ) : (
        <PrescriptionTable
          data={prescriptions}
          hideSearch
          onDeleted={(id) => setPrescriptions((prev) => prev.filter((p) => p.id !== id))}
        />
      )}
    </PageContainer>
  );
}
