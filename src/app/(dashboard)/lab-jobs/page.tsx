"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { Boxes, Building2, Calendar, RefreshCw, Search, Upload, X } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/EmptyState";
import { StockPagination } from "@/components/inventory/StockPagination";
import { LabJobStatusBadge } from "@/components/lab-jobs/LabJobStatusBadge";
import { LabJobActions } from "@/components/lab-jobs/LabJobActions";
import { LabJobService, type ApiLabJob } from "@/services/lab-job.service";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import { LAB_JOB_STATUSES, LAB_JOB_STATUS_CONFIG } from "@/lib/lab-jobs/status";
import { powerSnapshotLines } from "@/lib/prescriptions/power";
import { formatCurrency } from "@/lib/utils";

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;

/**
 * Lab Jobs: the workshop queue. One row per lens line sold, with the order,
 * customer, prescription power, due date and a click-to-advance status, plus
 * the order form print and "order ready" WhatsApp the reference ERP offers
 * on its Pending Orders screen.
 */
export default function LabJobsPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [expectedFrom, setExpectedFrom] = useState("");
  const [expectedTo, setExpectedTo] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [refresh, setRefresh] = useState(0);
  // Taken once per visit so "overdue" is not recomputed from the clock on every render.
  const [now] = useState(() => Date.now());

  const [jobs, setJobs] = useState<ApiLabJob[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [settings, setSettings] = useState<ApiSettings | null>(null);

  useEffect(() => {
    let alive = true;
    SettingsService.getSettings().then((s) => { if (alive) setSettings(s); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      setIsLoading(true);
      setError(false);
      LabJobService.getLabJobs({ status: statusFilter, search, expectedFrom, expectedTo, page: currentPage, limit: pageSize })
        .then((res) => { if (!alive) return; setJobs(res.data); setTotal(res.total); })
        .catch(() => { if (alive) setError(true); })
        .finally(() => { if (alive) setIsLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [statusFilter, search, expectedFrom, expectedTo, currentPage, pageSize, refresh]);

  const triggerRefresh = useCallback(() => setRefresh((r) => r + 1), []);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = !!(statusFilter || search || expectedFrom || expectedTo);
  const clearFilters = () => { setStatusFilter(""); setSearch(""); setExpectedFrom(""); setExpectedTo(""); setCurrentPage(1); };

  return (
    <PageContainer
      title="Lab Jobs"
      description={`Track the manufacturing and fitting status of customer orders (${total} job${total === 1 ? "" : "s"}).`}
      action={
        <>
          <Button variant="outline" asChild>
            <Link href="/lab-jobs/import"><Upload className="mr-2 h-4 w-4" /> Import</Link>
          </Button>
          <Button asChild>
            <Link href="/lab-jobs/new"><Boxes className="mr-2 h-4 w-4" /> New Lab Job</Link>
          </Button>
        </>
      }
    >
      {/* Search and date filters, like the reference ERP's pending-orders search bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-6 space-y-1.5">
          <Label htmlFor="lab-search">Search</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input id="lab-search" className="pl-9" placeholder="Job no, order no, customer, mobile, product or Rx…" value={search} onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }} />
          </div>
        </div>
        <div className="md:col-span-2 space-y-1.5">
          <Label htmlFor="lab-from">Delivery from</Label>
          <Input id="lab-from" type="date" value={expectedFrom} onChange={(e) => { setExpectedFrom(e.target.value); setCurrentPage(1); }} />
        </div>
        <div className="md:col-span-2 space-y-1.5">
          <Label htmlFor="lab-to">Delivery to</Label>
          <Input id="lab-to" type="date" value={expectedTo} onChange={(e) => { setExpectedTo(e.target.value); setCurrentPage(1); }} />
        </div>
        <div className="md:col-span-2 flex gap-2">
          {hasFilters && (
            <Button variant="outline" className="w-full" onClick={clearFilters}><X className="mr-2 h-4 w-4" /> Clear</Button>
          )}
        </div>
      </div>

      {/* Status chips */}
      <div className="flex flex-wrap gap-2">
        {["", ...LAB_JOB_STATUSES].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => { setStatusFilter(s); setCurrentPage(1); }}
            className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
              statusFilter === s ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-accent text-muted-foreground"
            }`}
          >
            {s === "" ? "All Statuses" : LAB_JOB_STATUS_CONFIG[s as keyof typeof LAB_JOB_STATUS_CONFIG].label}
          </button>
        ))}
      </div>

      {isLoading && jobs.length === 0 ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <RefreshCw className="h-5 w-5 animate-spin mr-2" /> Loading lab jobs…
        </div>
      ) : error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20 flex flex-col items-center">
          Failed to load lab jobs.
          <button className="mt-2 text-sm underline" onClick={triggerRefresh}>Retry</button>
        </div>
      ) : jobs.length === 0 ? (
        <EmptyState
          title="No Lab Jobs"
          description={hasFilters ? "No jobs match these filters." : "Create an invoice with a lens to auto-generate a lab job, or add one manually."}
          actionLabel="Add Lab Job"
          actionHref="/lab-jobs/new"
          icon={Boxes}
        />
      ) : (
        <div className={`rounded-xl border border-border overflow-x-auto shadow-sm ${isLoading ? "opacity-60" : ""}`}>
          <table className="min-w-full divide-y divide-border" data-testid="lab-jobs-table">
            <thead className="bg-muted/50">
              <tr>
                {["Job", "Order", "Customer", "Vendor", "Delivery", "Status", "Actions"].map((h) => (
                  <th key={h} className={`px-4 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider ${h === "Actions" ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-card divide-y divide-border">
              {jobs.map((job) => {
                const customerName = job.customerName || job.invoice?.customer?.name || "Walk-in Customer";
                const phone = job.customerPhone || job.invoice?.customer?.phone;
                const due = job.expectedDate || job.invoice?.deliveryDate;
                const overdue = !!due && !["DELIVERED", "CANCELLED"].includes(job.status) && new Date(due).getTime() < now - 86_400_000;
                const balance = Number(job.invoice?.balanceAmount ?? 0);
                return (
                  <tr key={job.id} className="hover:bg-muted/30 transition-colors align-top" data-testid="lab-job-row">
                    <td className="px-4 py-3">
                      <div className="font-medium text-sm">{job.productName || job.jobTitle}</div>
                      <div className="text-xs font-mono text-muted-foreground">{job.jobTicketNumber}{Number(job.quantity) > 1 ? ` · × ${job.quantity}` : ""}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {job.prescriptionId ? (
                          <RecordLink href={`/prescriptions/${job.prescriptionId}`} className="text-primary hover:underline">Rx {job.prescriptionNumber || "#"}</RecordLink>
                        ) : (
                          <span className="italic">No Rx</span>
                        )}
                        {job.rxEyes?.length ? ` (${job.rxEyes.join("+")})` : ""}
                      </div>
                      {job.rxPower && (
                        <div className="text-xs text-muted-foreground mt-0.5 space-y-0.5" data-testid="job-rx-power">
                          {powerSnapshotLines(job.rxPower).map((t) => <div key={t}>{t}</div>)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">
                      {job.invoiceId ? (
                        <RecordLink href={`/orders/${job.invoiceId}`} className="text-primary hover:underline font-mono">{job.invoiceNumber || job.invoice?.invoiceNumber || "#"}</RecordLink>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                      <div className="text-xs text-muted-foreground">{fmtDate(job.invoice?.createdAt || job.createdAt)}</div>
                      {balance > 0 && <div className="text-xs text-destructive">Due {formatCurrency(balance)}</div>}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="font-medium">{customerName}</div>
                      {phone && <div className="text-xs text-muted-foreground">{phone}</div>}
                      {job.rxPower?.patientName && job.rxPower.patientName !== customerName && (
                        <div className="text-xs text-muted-foreground">Patient: {job.rxPower.patientName}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {job.vendor ? (
                        <div className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />{job.vendor.name}</div>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">In-house</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">
                      {due ? (
                        <div className={`flex items-center gap-1.5 ${overdue ? "text-destructive font-medium" : ""}`} title={overdue ? "Past the promised date" : undefined}>
                          <Calendar className="h-3.5 w-3.5 shrink-0" />{fmtDate(due)}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                      {job.reminderCount ? <div className="text-xs text-muted-foreground">Reminded {job.reminderCount}×</div> : null}
                    </td>
                    <td className="px-4 py-3">
                      <LabJobStatusBadge job={job} onUpdated={triggerRefresh} />
                    </td>
                    <td className="px-4 py-3">
                      <LabJobActions job={job} shopName={settings?.businessName} shopPhone={settings?.phone} onChanged={triggerRefresh} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <StockPagination
            currentPage={Math.min(currentPage, totalPages)}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={total}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
          />
        </div>
      )}
    </PageContainer>
  );
}
