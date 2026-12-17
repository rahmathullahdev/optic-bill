import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Patch } from '@sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { powerSnapshot, type RxEye } from '@/lib/prescriptions/power';

const schema = z.object({
  prescriptionId: z.string().min(1),
  eyes: z.array(z.enum(['R', 'L'])).min(1).default(['R', 'L']),
});

/**
 * POST /api/lab-jobs/:id/prescription { prescriptionId, eyes }
 * Changes the prescription a sold lens is made to, after the sale. Updates
 * the job and the matching invoice line together, like "Update Prescription"
 * on the reference ERP's pending order. Stock is not touched.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST', 'CASHIER']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: 'prescriptionId and eyes are required' }, { status: 400 });
    const { prescriptionId, eyes } = parsed.data;

    const job: any = await SanityStore.fetchOne('labJob', id);
    if (!job) return NextResponse.json({ success: false, message: 'Lab job not found' }, { status: 404 });
    if (job.status === 'CANCELLED') return NextResponse.json({ success: false, message: 'The bill of this lab job was cancelled' }, { status: 409 });
    if (job.status === 'DELIVERED') return NextResponse.json({ success: false, message: 'This job is already delivered' }, { status: 409 });

    const [rx, invoice] = await Promise.all([
      SanityStore.fetchOne<any>('prescription', prescriptionId),
      job.invoiceId ? SanityStore.fetchOne<any>('invoice', String(job.invoiceId)) : null,
    ]);
    if (!rx) return NextResponse.json({ success: false, message: 'Prescription not found' }, { status: 404 });
    const customerId = String(job.customerId || invoice?.customerId || '');
    if (customerId && String(rx.customerId) !== customerId) {
      return NextResponse.json({ success: false, message: `Prescription ${rx.prescriptionNumber || ''} belongs to another customer`.replace(/\s+/g, ' ') }, { status: 400 });
    }

    const rxPower = powerSnapshot(rx, eyes as RxEye[]);
    const now = new Date().toISOString();
    const rxFields = { prescriptionId: String(rx.id), prescriptionNumber: rx.prescriptionNumber || null, rxEyes: eyes, rxPower };

    // Who changed the power, from what to what; kept on the job and the bill.
    const change = {
      _key: now, changedAt: now, changedBy: authGuard.id, changedByName: authGuard.fullName || authGuard.email,
      jobTicketNumber: job.jobTicketNumber || null, productName: job.productName || null,
      from: job.prescriptionId ? { prescriptionId: job.prescriptionId, prescriptionNumber: job.prescriptionNumber || null, power: job.rxPower || null } : null,
      to: { prescriptionId: rxFields.prescriptionId, prescriptionNumber: rxFields.prescriptionNumber, power: rxPower },
    };
    const withHistory = (p: Patch) => p.setIfMissing({ prescriptionHistory: [] }).append('prescriptionHistory', [change]);

    const tx = SanityStore.transaction();
    tx.patch(String(job._id || job.id), (p: Patch) => withHistory(p).set({ ...rxFields, updatedAt: now }));
    if (invoice) {
      const items: any[] = Array.isArray(invoice.items) ? invoice.items : [];
      let idx = items.findIndex((it) => String(it.productId) === String(job.productId) && String(it.prescriptionId || '') === String(job.prescriptionId || ''));
      if (idx < 0) idx = items.findIndex((it) => String(it.productId) === String(job.productId));
      if (idx >= 0) {
        tx.patch(String(invoice._id || invoice.id), (p: Patch) => withHistory(p).set({
          [`items[${idx}].prescriptionId`]: rxFields.prescriptionId,
          [`items[${idx}].prescriptionNumber`]: rxFields.prescriptionNumber,
          [`items[${idx}].rxEyes`]: eyes,
          [`items[${idx}].rxPower`]: rxPower,
          updatedAt: now,
        }));
      }
    }
    await tx.commit();

    return NextResponse.json({ success: true, data: { ...job, ...rxFields, updatedAt: now } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
