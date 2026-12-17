import type { Patch } from '@sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { messageAboutBill } from '@/lib/messages/send';
import { LAB_JOB_STATUSES, deliveryStatusFromJobs, jobStatusForDelivery, type LabJobStatus } from './status';

type DeliveryStatus = 'PENDING' | 'READY' | 'DELIVERED';

const MILESTONES = [['SENT_TO_LAB', 'sentToLabDate'], ['READY', 'readyDate'], ['DELIVERED', 'deliveredDate']] as const;
const step = (status: unknown) => LAB_JOB_STATUSES.indexOf(String(status) as LabJobStatus);

/**
 * Dates to write on a job that moves to a status: the date of that milestone, and nothing on the ones after it.
 * A job moved back keeps the date it first reached the step, so an undo leaves no trace of the mistake.
 */
export function jobStatusStamps(job: any, status: string, body: Record<string, any> = {}): Record<string, string | null> {
  const stamps: Record<string, string | null> = {};
  for (const [milestone, field] of MILESTONES) {
    if (milestone === status) stamps[field] = body[field] || (step(job?.status) > step(status) && job[field]) || new Date().toISOString();
    else if (step(milestone) > step(status) && job?.[field]) stamps[field] = null;
  }
  return stamps;
}

/**
 * The invoice patch that keeps its delivery status in step with its jobs:
 * all delivered → DELIVERED, all at least ready → READY, else PENDING.
 */
export function invoiceDeliveryPatch(invoice: any, jobs: any[], now = new Date().toISOString()): Record<string, any> {
  const deliveryStatus = deliveryStatusFromJobs(jobs.map((j) => String(j.status)));
  const patch: Record<string, any> = { deliveryStatus, labJobIds: jobs.map((j) => String(j._id || j.id)), updatedAt: now };
  if (deliveryStatus === 'DELIVERED' && !invoice?.deliveredAt) patch.deliveredAt = now;
  if (deliveryStatus !== 'DELIVERED' && invoice?.deliveredAt) patch.deliveredAt = null;
  return patch;
}

/** Closes the jobs of a cancelled bill. A job already handed over stays delivered. */
export async function cancelLabJobs(invoiceId: string): Promise<number> {
  const jobs = await SanityStore.fetchAll<any>('labJob', 'invoiceId == $invoiceId && !(status in ["DELIVERED", "CANCELLED"])', { invoiceId });
  if (!jobs.length) return 0;
  const now = new Date().toISOString();
  const tx = SanityStore.transaction();
  for (const job of jobs) tx.patch(String(job._id || job.id), (p: Patch) => p.set({ status: 'CANCELLED', cancelledAt: now, updatedAt: now }));
  await tx.commit();
  return jobs.length;
}

/**
 * Applies a delivery status set directly on the order to all of its lab jobs,
 * in one transaction with the invoice patch, so the two never disagree.
 */
export async function setInvoiceDeliveryStatus(invoice: any, deliveryStatus: DeliveryStatus): Promise<any> {
  const invoiceId = String(invoice._id || invoice.id);
  const jobs = await SanityStore.fetchAll<any>('labJob', 'invoiceId == $invoiceId', { invoiceId: String(invoice.id) });
  const now = new Date().toISOString();
  const invoicePatch: Record<string, any> = { deliveryStatus, updatedAt: now };
  if (deliveryStatus === 'DELIVERED') invoicePatch.deliveredAt = now;
  else if (invoice.deliveredAt) invoicePatch.deliveredAt = null;

  const tx = SanityStore.transaction();
  tx.patch(invoiceId, (p: Patch) => p.set(invoicePatch));
  for (const job of jobs) {
    const next = jobStatusForDelivery(String(job.status), deliveryStatus);
    if (!next) continue;
    tx.patch(String(job._id || job.id), (p: Patch) => p.set({ status: next, updatedAt: now, ...jobStatusStamps(job, next) }));
  }
  await tx.commit();
  if (deliveryStatus === 'DELIVERED') messageAboutBill('FEEDBACK', String(invoice.id));
  return { ...invoice, ...invoicePatch };
}
