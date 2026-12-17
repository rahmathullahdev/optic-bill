import type { Patch } from '@sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { isLabJobStatus } from './status';
import { invoiceDeliveryPatch, jobStatusStamps } from './sync';
import { messageAboutBill } from '@/lib/messages/send';
import { confirmSale } from '@/lib/invoices/confirm';
import { isOrder } from '@/lib/invoices/stage';

/** Fields staff may change on a job; identity, money and Rx snapshots are set elsewhere. */
const EDITABLE_FIELDS = ['status', 'vendorId', 'expectedDate', 'notes', 'jobTitle', 'readyDate', 'deliveredDate', 'sentToLabDate'] as const;

/**
 * Applies an edit body to a lab job. A status change also recomputes the
 * invoice's delivery status, in the same transaction, so a click on the
 * status badge costs one read burst and one commit.
 */
export async function updateLabJob(id: string, body: Record<string, any>, userId: string): Promise<{ updated: any } | { error: string; status: number }> {
  const patch: Record<string, any> = {};
  for (const field of EDITABLE_FIELDS) if (field in body) patch[field] = body[field];
  if ('status' in body) {
    const status = String(body.status || '').toUpperCase();
    if (!isLabJobStatus(status)) return { error: 'Invalid lab job status', status: 400 };
    if (status === 'CANCELLED') return { error: 'Cancel the bill to cancel its lab job', status: 400 };
    patch.status = status;
  }
  if (body.vendorId !== undefined) patch.vendorId = body.vendorId ? String(body.vendorId) : undefined;
  if (!Object.keys(patch).length) return { error: 'No editable fields supplied', status: 400 };

  const job: any = await SanityStore.fetchOne('labJob', id);
  if (!job) return { error: 'Lab job not found', status: 404 };
  if (job.status === 'CANCELLED') return { error: 'The bill of this lab job was cancelled', status: 409 };
  if (patch.status && patch.status !== job.status) Object.assign(patch, jobStatusStamps(job, patch.status, body));

  const now = new Date().toISOString();
  const jobId = String(job._id || job.id);
  const statusChanged = 'status' in patch && patch.status !== job.status;

  const [invoice, siblings] = statusChanged && job.invoiceId
    ? await Promise.all([
        SanityStore.fetchOne<any>('invoice', String(job.invoiceId)),
        SanityStore.fetchAll<any>('labJob', 'invoiceId == $invoiceId', { invoiceId: String(job.invoiceId) }),
      ])
    : [null, []];

  const tx = SanityStore.transaction();
  tx.patch(jobId, (p: Patch) => p.set({ ...patch, updatedAt: now }));
  if (invoice) {
    const jobsAfter = siblings.map((s: any) => (String(s._id || s.id) === jobId ? { ...s, status: patch.status } : s));
    if (!jobsAfter.some((s: any) => String(s._id || s.id) === jobId)) jobsAfter.push({ ...job, status: patch.status });
    tx.patch(String(invoice._id || invoice.id), (p: Patch) => p.set(invoiceDeliveryPatch(invoice, jobsAfter, now)));
  }
  await tx.commit();
  // The last job handed over makes a booked order a sale.
  if (invoice && patch.status === 'DELIVERED') {
    const after = await SanityStore.fetchOne<any>('invoice', String(invoice.id));
    if (after?.deliveryStatus === 'DELIVERED') {
      if (isOrder(invoice)) await confirmSale(String(invoice.id), userId);
      messageAboutBill('FEEDBACK', String(invoice.id));
    }
  }

  return { updated: { ...job, ...patch, updatedAt: now } };
}
