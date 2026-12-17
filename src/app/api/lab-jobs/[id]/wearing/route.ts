import { NextResponse } from 'next/server';
import type { Patch } from '@sanity/client';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { tidyWearing, wearingSchema } from '@/lib/prescriptions/wearing';

const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** POST /api/lab-jobs/:id/wearing { wearing }: saves the fitting measurements on the job and on the bill line it was made for. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = z.object({ wearing: wearingSchema.nullable() }).safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Check the measurements');
    const job = await SanityStore.fetchOne<any>('labJob', (await params).id);
    if (!job) return fail('Lab job not found', 404);
    if (job.status === 'CANCELLED') return fail('The bill of this lab job was cancelled', 409);
    if (job.status === 'DELIVERED') return fail('This job is already delivered', 409);

    const wearing = tidyWearing(parsed.data.wearing);
    const updatedAt = new Date().toISOString();
    const invoice = job.invoiceId ? await SanityStore.fetchOne<any>('invoice', String(job.invoiceId)) : null;
    const items: any[] = Array.isArray(invoice?.items) ? invoice.items : [];
    let line = items.findIndex((i) => String(i.productId) === String(job.productId) && String(i.prescriptionId || '') === String(job.prescriptionId || ''));
    if (line < 0) line = items.findIndex((i) => String(i.productId) === String(job.productId));
    const put = (p: Patch, path: string) => (wearing ? p.set({ [path]: wearing, updatedAt }) : p.unset([path]).set({ updatedAt }));

    const tx = SanityStore.transaction();
    tx.patch(String(job._id || job.id), (p: Patch) => put(p, 'wearing'));
    if (line >= 0) tx.patch(String(invoice._id || invoice.id), (p: Patch) => put(p, `items[${line}].wearing`));
    await tx.commit();
    return NextResponse.json({ success: true, data: { wearing } });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
