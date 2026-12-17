"use client";

import { useState } from "react";
import { Check, ChevronDown, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LAB_JOB_STATUSES, LAB_JOB_STATUS_COLORS, LAB_JOB_STATUS_CONFIG, labJobStatusLabel, type LabJobStatus } from "@/lib/lab-jobs/status";
import { isOrder } from "@/lib/invoices/stage";
import { LabJobService } from "@/services/lab-job.service";

interface LabJobStatusBadgeProps {
  job: { id: string; status: string; jobTicketNumber?: string; invoice?: { saleStage?: string | null } | null };
  /** Called after the status changed so the caller can refetch. */
  onUpdated?: () => void;
  readOnly?: boolean;
}

/** Cancelled is set by cancelling the bill, never picked. */
const CHOICES = LAB_JOB_STATUSES.filter((s) => s !== "CANCELLED");

/** The job's status pill. Opens a list to move the job to any step, forwards or back, and offers Undo after each change. */
export function LabJobStatusBadge({ job, onUpdated, readOnly }: LabJobStatusBadgeProps) {
  const [isUpdating, setIsUpdating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const label = labJobStatusLabel(job.status);
  const colorClass = LAB_JOB_STATUS_COLORS[job.status as LabJobStatus] || "bg-muted text-muted-foreground border-border";
  const canChange = !readOnly && job.status !== "CANCELLED";

  const move = async (to: LabJobStatus, undoTo?: LabJobStatus) => {
    setIsUpdating(true);
    try {
      await LabJobService.setStatus(job.id, to);
      toast.success(`${job.jobTicketNumber || "Job"} ${undoTo ? "moved" : "put back"} to "${LAB_JOB_STATUS_CONFIG[to].label}"`, undoTo ? { duration: 10000, action: { label: "Undo", onClick: () => void move(undoTo) } } : undefined);
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Failed to update status");
    } finally {
      setIsUpdating(false);
    }
  };

  const pick = (to: LabJobStatus) => {
    if (to === job.status || isUpdating) return;
    if (to === "DELIVERED" && isOrder(job.invoice)) setConfirming(true);
    else void move(to, job.status as LabJobStatus);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            disabled={!canChange || isUpdating}
            data-testid="lab-job-status"
            aria-label={`Status: ${label}`}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium transition-all ${colorClass} ${canChange ? "cursor-pointer hover:opacity-80" : "cursor-default"}`}
            title={canChange ? "Change status" : label}
          >
            {isUpdating && <RefreshCw className="h-3 w-3 animate-spin" />}
            {label}
            {canChange && !isUpdating && <ChevronDown className="h-3 w-3 opacity-60" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-44">
          {CHOICES.map((s) => (
            <DropdownMenuItem key={s} onClick={(e: React.MouseEvent) => { e.stopPropagation(); pick(s); }} data-testid={`lab-job-status-${s}`} className="justify-between py-1.5">
              <span className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full border ${LAB_JOB_STATUS_COLORS[s]}`} />{LAB_JOB_STATUS_CONFIG[s].label}</span>
              {s === job.status && <Check className="h-4 w-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent onClick={(e: React.MouseEvent) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark as delivered?</AlertDialogTitle>
            <AlertDialogDescription>When the last job of this order is delivered, the order becomes a sale and gets a bill number. You can move the job back afterwards, but the sale stays.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="lab-job-deliver" onClick={() => { setConfirming(false); void move("DELIVERED", job.status as LabJobStatus); }}>Mark delivered</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
