"use client";

import { useState } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { LAB_JOB_STATUS_COLORS, LAB_JOB_STATUS_CONFIG, type LabJobStatus } from "@/lib/lab-jobs/status";
import { LabJobService } from "@/services/lab-job.service";

interface LabJobStatusBadgeProps {
  job: { id: string; status: string };
  /** Called after the status moved on so the caller can refetch. */
  onUpdated?: () => void;
  /** Read-only badge, no click-to-advance. */
  readOnly?: boolean;
}

/** The job's status pill; one click moves it to the next step of the workflow. */
export function LabJobStatusBadge({ job, onUpdated, readOnly }: LabJobStatusBadgeProps) {
  const [isUpdating, setIsUpdating] = useState(false);
  const cfg = LAB_JOB_STATUS_CONFIG[job.status as LabJobStatus] || { label: job.status };
  const colorClass = LAB_JOB_STATUS_COLORS[job.status as LabJobStatus] || "bg-muted text-muted-foreground border-border";
  const canAdvance = !readOnly && !!cfg.next;

  const advanceStatus = async () => {
    if (!cfg.next || isUpdating || readOnly) return;
    setIsUpdating(true);
    try {
      await LabJobService.setStatus(job.id, cfg.next);
      toast.success(`Job moved to "${LAB_JOB_STATUS_CONFIG[cfg.next].label}"`);
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Failed to update status");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); void advanceStatus(); }}
      disabled={!canAdvance || isUpdating}
      data-testid="lab-job-status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-all ${colorClass} ${canAdvance ? "cursor-pointer hover:opacity-80 active:scale-95" : "cursor-default"}`}
      title={canAdvance ? `Click to move to "${LAB_JOB_STATUS_CONFIG[cfg.next!].label}"` : cfg.label}
    >
      {isUpdating && <RefreshCw className="h-3 w-3 animate-spin" />}
      {cfg.label}
      {canAdvance && !isUpdating && <ChevronDown className="h-3 w-3 opacity-60" />}
    </button>
  );
}
