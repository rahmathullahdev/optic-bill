import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

async function syncInvoiceDelivery(invoiceId?: string) {
  if (!invoiceId) return;
  const invoice: any = await SanityStore.fetchOne('invoice', String(invoiceId));
  if (!invoice) return;
  const jobs = await SanityStore.fetchAll<any>('labJob', 'invoiceId == $invoiceId', { invoiceId: String(invoice.id) });
  if (!jobs.length) return;
  const statuses = jobs.map((j: any) => String(j.status));
  let deliveryStatus = invoice.deliveryStatus || 'PENDING';
  if (statuses.every(s => s === 'DELIVERED')) deliveryStatus = 'DELIVERED';
  else if (statuses.every(s => s === 'READY' || s === 'DELIVERED')) deliveryStatus = 'READY';
  else deliveryStatus = 'PENDING';
  await SanityStore.update('invoice', invoice.id, { deliveryStatus, labJobIds: jobs.map((j: any) => j.id) });
}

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

async function updateJob(req: Request, id: string) {
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, any> = { ...body };
  if (body.status) {
    patch.status = String(body.status);
    if (patch.status === 'DELIVERED') patch.deliveredDate = body.deliveredDate || new Date().toISOString();
    if (patch.status === 'READY') patch.readyDate = body.readyDate || new Date().toISOString();
  }
  if (body.vendorId !== undefined) patch.vendorId = body.vendorId ? String(body.vendorId) : undefined;
  if (body.invoiceId !== undefined) patch.invoiceId = body.invoiceId ? String(body.invoiceId) : undefined;
  const updated = await SanityStore.update<any>('labJob', id, patch);
  await syncInvoiceDelivery(updated?.invoiceId);
  return updated;
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;
  try {
    const { id } = await params;
    const updated = await updateJob(req, id);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;
  try {
    const { id } = await params;
    const updated = await updateJob(req, id);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
