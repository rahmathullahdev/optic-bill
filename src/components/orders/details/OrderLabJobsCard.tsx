"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink as Link } from "@/components/layout/NavLink";
import { RecordLink } from "@/components/shared/RecordLink";
import { FlaskConical, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LabJobStatusBadge } from "@/components/lab-jobs/LabJobStatusBadge";
import { LabJobActions } from "@/components/lab-jobs/LabJobActions";
import { LabJobService, type ApiLabJob } from "@/services/lab-job.service";
import { powerSnapshotLines } from "@/lib/prescriptions/power";
import { wearingLines } from "@/lib/prescriptions/wearing";
import type { ApiInvoice } from "@/types/order";

interface OrderLabJobsCardProps {
  invoice: ApiInvoice;
  shopName?: string | null;
  shopPhone?: string | null;
  /** Called when a job's status or prescription changed, so the order can refetch. */
  onChanged?: () => void;
  /** The jobs the page arrived with (page.tsx); given, the first load is skipped. */
  initialJobs?: ApiLabJob[];
}

/**
 * The lab jobs behind an order, shown on the order page like the reference
 * ERP shows everything on the order itself: progress, prescription, and the
 * order form print.
 */
export function OrderLabJobsCard({ invoice, shopName, shopPhone, onChanged, initialJobs }: OrderLabJobsCardProps) {
  const [jobs, setJobs] = useState<ApiLabJob[] | null>(initialJobs ?? null);
  const [tick, setTick] = useState(0);
  const skipFirstLoad = useRef(initialJobs !== undefined);

  const load = useCallback(() => {
    let alive = true;
    LabJobService.getLabJobs({ invoiceId: invoice.id })
      .then((res) => { if (alive) setJobs(res.data); })
      .catch(() => { if (alive) setJobs([]); });
    return () => { alive = false; };
  }, [invoice.id]);

  useEffect(() => {
    if (skipFirstLoad.current) {
      skipFirstLoad.current = false;
      return;
    }
    return load();
  }, [load, tick]);

  const refresh = () => { setTick((t) => t + 1); onChanged?.(); };

  return (
    <div className="bg-card p-6 rounded-lg border border-border shadow-sm" data-testid="order-lab-jobs">
      <div className="flex items-center justify-between border-b border-border pb-2 mb-4 gap-2">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2"><FlaskConical className="h-5 w-5 text-primary" /> Lab Jobs</h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <RecordLink href={`/orders/${invoice.id}/order-form`} target="_blank"><FileText className="mr-2 h-4 w-4" /> Order Form</RecordLink>
          </Button>
          {jobs && jobs.length === 0 && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/lab-jobs/new?invoiceId=${invoice.id}`}>Send to Lab</Link>
            </Button>
          )}
        </div>
      </div>

      {jobs === null ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading lab jobs…</div>
      ) : jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No lab work on this order. Lens lines create a job automatically at checkout.</p>
      ) : (
        <ul className="divide-y divide-border">
          {jobs.map((job) => (
            <li key={job.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-3" data-testid="order-lab-job">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{job.jobTicketNumber}</span>
                  <span className="font-medium text-sm">{job.productName || job.jobTitle}</span>
                  {Number(job.quantity) > 1 && <span className="text-xs text-muted-foreground">× {job.quantity}</span>}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {job.prescriptionId ? (
                    <RecordLink href={`/prescriptions/${job.prescriptionId}`} className="text-primary hover:underline">Rx {job.prescriptionNumber || "#"}</RecordLink>
                  ) : (
                    <span className="italic">No prescription attached</span>
                  )}
                  {job.rxEyes?.length ? ` · ${job.rxEyes.join(" + ")}` : ""}
                  {job.vendor?.name ? ` · ${job.vendor.name}` : " · In-house"}
                  {job.expectedDate ? ` · Due ${new Date(job.expectedDate).toLocaleDateString("en-IN")}` : ""}
                </div>
                {job.rxPower && (
                  <div className="text-xs text-muted-foreground mt-0.5">{powerSnapshotLines(job.rxPower).join("  ·  ")}</div>
                )}
                {job.wearing && <div className="text-xs text-muted-foreground mt-0.5" data-testid="job-wearing-text">Fitting: {wearingLines(job.wearing).join("  ·  ")}</div>}
              </div>
              <div className="flex items-center gap-2 sm:justify-end">
                <LabJobStatusBadge job={job} onUpdated={refresh} />
                <LabJobActions job={job} shopName={shopName} shopPhone={shopPhone} hideViewOrder onChanged={refresh} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
