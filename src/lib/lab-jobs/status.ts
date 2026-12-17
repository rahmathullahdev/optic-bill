/**
 * Lab job workflow shared by the Lab Jobs page, the order detail page and the
 * API routes. A job walks Pending → Sent to Lab → Processing → Received →
 * Ready → Delivered; the invoice's delivery status is derived from its jobs
 * (see src/lib/lab-jobs/sync.ts).
 */
export type LabJobStatus = "PENDING" | "SENT_TO_LAB" | "PROCESSING" | "RECEIVED" | "READY" | "DELIVERED" | "CANCELLED";

export const LAB_JOB_STATUSES: LabJobStatus[] = ["PENDING", "SENT_TO_LAB", "PROCESSING", "RECEIVED", "READY", "DELIVERED", "CANCELLED"];

export const LAB_JOB_STATUS_CONFIG: Record<LabJobStatus, { label: string; next?: LabJobStatus }> = {
  PENDING:     { label: "Pending",     next: "SENT_TO_LAB" },
  SENT_TO_LAB: { label: "Sent to Lab", next: "PROCESSING" },
  PROCESSING:  { label: "Processing",  next: "RECEIVED" },
  RECEIVED:    { label: "Received",    next: "READY" },
  READY:       { label: "Ready",       next: "DELIVERED" },
  DELIVERED:   { label: "Delivered" },
  // Set when the bill is cancelled; never picked by hand.
  CANCELLED:   { label: "Cancelled" },
};

export const LAB_JOB_STATUS_COLORS: Record<LabJobStatus, string> = {
  PENDING:     "bg-yellow-500/10 text-yellow-600 border-yellow-500/30",
  SENT_TO_LAB: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  PROCESSING:  "bg-purple-500/10 text-purple-600 border-purple-500/30",
  RECEIVED:    "bg-teal-500/10 text-teal-600 border-teal-500/30",
  READY:       "bg-green-500/10 text-green-600 border-green-500/30",
  DELIVERED:   "bg-muted text-muted-foreground border-border",
  CANCELLED:   "bg-red-500/10 text-red-600 border-red-500/30",
};

export function labJobStatusLabel(status: string | null | undefined): string {
  return LAB_JOB_STATUS_CONFIG[status as LabJobStatus]?.label ?? String(status || "");
}

export function isLabJobStatus(value: unknown): value is LabJobStatus {
  return typeof value === "string" && (LAB_JOB_STATUSES as string[]).includes(value);
}

/** Order delivery status implied by a set of job statuses (all delivered → DELIVERED, all at least ready → READY). */
export function deliveryStatusFromJobs(all: string[]): "PENDING" | "READY" | "DELIVERED" {
  const statuses = all.filter((s) => s !== "CANCELLED");
  if (!statuses.length) return "PENDING";
  if (statuses.every((s) => s === "DELIVERED")) return "DELIVERED";
  if (statuses.every((s) => s === "READY" || s === "DELIVERED")) return "READY";
  return "PENDING";
}

/**
 * Job status to apply when staff set the order's delivery status directly
 * (from the Pending Orders menu). Jobs already further along are left alone.
 */
export function jobStatusForDelivery(current: string, delivery: "PENDING" | "READY" | "DELIVERED"): LabJobStatus | null {
  if (current === "CANCELLED") return null;
  if (delivery === "DELIVERED") return current === "DELIVERED" ? null : "DELIVERED";
  if (delivery === "READY") return current === "READY" || current === "DELIVERED" ? null : "READY";
  // Back to pending: only undo a ready/delivered mark, keep lab progress.
  return current === "READY" || current === "DELIVERED" ? "RECEIVED" : null;
}
