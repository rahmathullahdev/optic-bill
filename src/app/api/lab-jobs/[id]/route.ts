import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { updateLabJob } from '@/lib/lab-jobs/update';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const job = await SanityStore.fetchOne<any>('labJob', id);
    if (!job) return NextResponse.json({ success: false, message: 'Lab job not found' }, { status: 404 });
    const [invoice, vendor] = await Promise.all([
      job.invoiceId ? SanityStore.fetchOne<any>('invoice', String(job.invoiceId)) : null,
      job.vendorId ? SanityStore.fetchOne<any>('vendor', String(job.vendorId)) : null,
    ]);
    return NextResponse.json({ success: true, data: { ...job, invoice, vendor } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

async function handleUpdate(req: Request, params: Promise<{ id: string }>) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const result = await updateLabJob(id, body, authGuard.id);
    if ('error' in result) return NextResponse.json({ success: false, message: result.error }, { status: result.status });
    return NextResponse.json({ success: true, data: result.updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleUpdate(req, params);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleUpdate(req, params);
}
