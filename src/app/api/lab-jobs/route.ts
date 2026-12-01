import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');
    const filter = status && status !== 'all' ? 'status == $status' : '';
    const jobs = await SanityStore.fetchAll<any>('labJob', filter, status ? { status } : {});

    const enriched = await Promise.all(jobs.map(async (job: any) => {
      const [invoice, vendor] = await Promise.all([
        job.invoiceId ? SanityStore.fetchOne<any>('invoice', String(job.invoiceId)) : null,
        job.vendorId ? SanityStore.fetchOne<any>('vendor', String(job.vendorId)) : null,
      ]);
      return {
        ...job,
        vendor: vendor ? { id: vendor.id, name: vendor.name } : job.vendor,
        invoice: invoice ? { id: invoice.id, invoiceNumber: invoice.invoiceNumber, customer: { name: invoice.customerName || 'Walk-in Customer' } } : job.invoice,
      };
    }));

    return NextResponse.json({ success: true, data: enriched });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const jobTicketNumber = body.jobTicketNumber || await nextDocumentNumber('lab-job', 'JOB', 1000);
    const newJob = await SanityStore.create('labJob', {
      ...body,
      jobTicketNumber,
      status: body.status || 'PENDING',
      invoiceId: body.invoiceId ? String(body.invoiceId) : undefined,
      vendorId: body.vendorId ? String(body.vendorId) : undefined,
      prescriptionId: body.prescriptionId ? String(body.prescriptionId) : undefined,
      createdBy: authGuard.id,
    });

    if (newJob.invoiceId) {
      const invoice: any = await SanityStore.fetchOne('invoice', String(newJob.invoiceId));
      if (invoice) {
        const labJobIds = Array.from(new Set([...(invoice.labJobIds || []), newJob.id]));
        await SanityStore.update('invoice', invoice.id, { labJobIds });
      }
    }

    return NextResponse.json({ success: true, data: newJob });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
