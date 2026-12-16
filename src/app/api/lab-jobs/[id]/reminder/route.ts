import { NextResponse } from 'next/server';
import type { Patch } from '@sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

/**
 * POST /api/lab-jobs/:id/reminder
 * Counts an "order ready" message sent to the customer (WhatsApp link opened
 * from the Lab Jobs page), like the reminder counter on the reference ERP.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const job: any = await SanityStore.fetchOne('labJob', id);
    if (!job) return NextResponse.json({ success: false, message: 'Lab job not found' }, { status: 404 });
    const now = new Date().toISOString();
    const tx = SanityStore.transaction();
    tx.patch(String(job._id || job.id), (p: Patch) => p.setIfMissing({ reminderCount: 0 }).inc({ reminderCount: 1 }).set({ lastReminderAt: now, updatedAt: now }));
    await tx.commit();
    return NextResponse.json({ success: true, data: { id: job.id, reminderCount: Number(job.reminderCount || 0) + 1, lastReminderAt: now } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
