import type { Patch } from '@sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { messageAboutBill } from '@/lib/messages/send';
import { deliveryStatusFromJobs, jobStatusForDelivery } from './status';

type DeliveryStatus = 'PENDING' | 'READY' | 'DELIVERED';

/** Dates stamped on a job when it reaches a milestone status. */
export function jobStatusStamps(status: string, body: Record<string, any> = {}): Record<string, string> {
  const now = new Date().toISOString();
  if (status === 'DELIVERED') return { deliveredDate: body.deliveredDate || now };
  if (status === 'READY') return { readyDate: body.readyDate || now };
  if (status === 'SENT_TO_LAB') return { sentToLabDate: body.sentToLabDate || now };
  return {};
}

/**
 * The invoice patch that keeps its delivery status in step with its jobs:
 * all delivered → DELIVERED, all at least ready → READY, else PENDING.
 */
export function invoiceDeliveryPatch(invoice: any, jobs: any[], now = new Date().toISOString()): Record<string, any> {
  const deliveryStatus = deliveryStatusFromJobs(jobs.map((j) => String(j.status)));
  const patch: Record<string, any> = { deliveryStatus, labJobIds: jobs.map((j) => String(j._id || j.id)), updatedAt: now };
  if (deliveryStatus === 'DELIVERED' && !invoice?.deliveredAt) patch.deliveredAt = now;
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

  const tx = SanityStore.transaction();
  tx.patch(invoiceId, (p: Patch) => p.set(invoicePatch));
  for (const job of jobs) {
    const next = jobStatusForDelivery(String(job.status), deliveryStatus);
    if (!next) continue;
    tx.patch(String(job._id || job.id), (p: Patch) => p.set({ status: next, updatedAt: now, ...jobStatusStamps(next) }));
  }
  await tx.commit();
  if (deliveryStatus === 'DELIVERED') messageAboutBill('FEEDBACK', String(invoice.id));
  return { ...invoice, ...invoicePatch };
}
