import { NextResponse } from 'next/server';
import type { Patch } from '@sanity/client';
import { SanityStore, formatDoc, nextDocumentNumber } from '@/lib/sanity/db';
import { sanityClient } from '@/lib/sanity/client';
import { branchContext, branchFilter, branchTag, reportBranch, requestBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { isLabJobStatus } from '@/lib/lab-jobs/status';

/** Attaches the invoice and vendor summaries to jobs with two batched reads instead of one per job. */
async function enrich(jobs: any[]): Promise<any[]> {
  const [invoices, vendors] = await Promise.all([
    SanityStore.fetchMany<any>('invoice', jobs.map((j) => j.invoiceId).filter(Boolean)),
    SanityStore.fetchMany<any>('vendor', jobs.map((j) => j.vendorId).filter(Boolean)),
  ]);
  const byId = (docs: any[]) => new Map(docs.flatMap((d) => [[String(d.id), d], [String(d._id), d]]));
  const invoiceMap = byId(invoices);
  const vendorMap = byId(vendors);
  return jobs.map((job) => {
    const invoice = job.invoiceId ? invoiceMap.get(String(job.invoiceId)) : null;
    const vendor = job.vendorId ? vendorMap.get(String(job.vendorId)) : null;
    return {
      ...job,
      vendor: vendor ? { id: vendor.id, name: vendor.name } : job.vendor,
      invoice: invoice
        ? {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            createdAt: invoice.createdAt,
            deliveryDate: invoice.deliveryDate ?? null,
            deliveryStatus: invoice.deliveryStatus ?? null,
            saleStage: invoice.saleStage ?? null,
            grandTotal: Number(invoice.grandTotal ?? invoice.finalAmount ?? 0),
            balanceAmount: invoice.status === 'VOID' ? 0 : Number(invoice.balanceAmount ?? 0),
            customer: { name: invoice.customerName || job.customerName || 'Walk-in Customer', phone: invoice.customerPhone || job.customerPhone || null },
          }
        : job.invoice,
    };
  });
}

/**
 * GET /api/lab-jobs
 * Filters: status, invoiceId, customerId, search (job no / invoice no /
 * customer name / phone / product), expectedFrom, expectedTo, dateFrom,
 * dateTo (created). page+limit page the result; without them every job is
 * returned. summary=1 returns only how many jobs there are of each status
 * (the dashboard's lab card), not the jobs.
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const get = (k: string) => (searchParams.get(k) || '').trim();
    const status = get('status');
    const search = get('search');
    const invoiceId = get('invoiceId');
    const customerId = get('customerId');
    const expectedFrom = get('expectedFrom');
    const expectedTo = get('expectedTo');
    const dateFrom = get('dateFrom');
    const dateTo = get('dateTo');
    const page = Number(searchParams.get('page'));
    const limit = Number(searchParams.get('limit'));

    const filters: string[] = [];
    const params: Record<string, any> = {};
    if (status && status !== 'all' && isLabJobStatus(status)) { filters.push('status == $status'); params.status = status; }
    if (invoiceId) { filters.push('invoiceId == $invoiceId'); params.invoiceId = invoiceId; }
    if (customerId) { filters.push('customerId == $customerId'); params.customerId = customerId; }
    if (search) {
      filters.push('(jobTicketNumber match $search || invoiceNumber match $search || customerName match $search || customerPhone match $search || productName match $search || jobTitle match $search || prescriptionNumber match $search)');
      params.search = `*${search}*`;
    }
    if (expectedFrom) { filters.push('expectedDate >= $expectedFrom'); params.expectedFrom = expectedFrom; }
    if (expectedTo) { filters.push('expectedDate <= $expectedTo'); params.expectedTo = `${expectedTo}T23:59:59`; }
    if (dateFrom) { filters.push('createdAt >= $dateFrom'); params.dateFrom = dateFrom; }
    if (dateTo) { filters.push('createdAt <= $dateTo'); params.dateTo = `${dateTo}T23:59:59`; }
    const ofBranch = branchFilter(await reportBranch(req));
    if (ofBranch.filter) { filters.push(ofBranch.filter); Object.assign(params, ofBranch.params); }
    const filter = filters.join(' && ');

    if (searchParams.get('summary') === '1') {
      const rows: { status?: string }[] = await sanityClient.fetch(`*[_type == "labJob" ${filter ? `&& ${filter}` : ''}]{ status }`, params);
      const byStatus: Record<string, number> = {};
      for (const r of rows) {
        const key = String(r.status || 'PENDING').toUpperCase();
        byStatus[key] = (byStatus[key] || 0) + 1;
      }
      return NextResponse.json({ success: true, data: { byStatus } });
    }

    if (page > 0 && limit > 0) {
      const start = (page - 1) * limit;
      const { data, total } = await SanityStore.fetchPaged<any>('labJob', filter, params, 'order(createdAt desc)', `[${start}...${start + limit}]`);
      return NextResponse.json({ success: true, data: await enrich(data), total, page, limit });
    }

    const jobs = await SanityStore.fetchAll<any>('labJob', filter, params);
    jobs.sort((a: any, b: any) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return NextResponse.json({ success: true, data: await enrich(jobs), total: jobs.length });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    // The number, the bill and the branch are read together; the job and the bill's job list are one write.
    const [jobTicketNumber, invoice] = await Promise.all([
      body.jobTicketNumber ? Promise.resolve(String(body.jobTicketNumber)) : nextDocumentNumber('lab-job', 'JOB', 1000),
      body.invoiceId ? SanityStore.fetchOne<any>('invoice', String(body.invoiceId)) : Promise.resolve(null),
    ]);
    if (body.invoiceId && !invoice) return NextResponse.json({ success: false, message: 'Bill not found' }, { status: 404 });
    if (invoice && ['VOID', 'CANCELLED'].includes(String(invoice.status || '').toUpperCase())) {
      return NextResponse.json({ success: false, message: 'This bill is cancelled; a lab job cannot be added to it' }, { status: 409 });
    }
    const at = invoice ? await branchContext(invoice.branchId) : await requestBranch(req);
    const jobDoc = SanityStore.newDoc('labJob', {
      ...body,
      ...branchTag(at.branch),
      jobTicketNumber,
      status: body.status || 'PENDING',
      invoiceId: invoice ? String(invoice.id) : undefined,
      invoiceNumber: invoice?.invoiceNumber || body.invoiceNumber,
      customerId: body.customerId || invoice?.customerId || undefined,
      customerName: body.customerName || invoice?.customerName || undefined,
      customerPhone: body.customerPhone || invoice?.customerPhone || undefined,
      expectedDate: body.expectedDate || invoice?.deliveryDate || undefined,
      vendorId: body.vendorId ? String(body.vendorId) : undefined,
      prescriptionId: body.prescriptionId ? String(body.prescriptionId) : undefined,
      createdBy: authGuard.id,
    });
    let tx = SanityStore.transaction().create(jobDoc);
    if (invoice) {
      const labJobIds = Array.from(new Set([...(invoice.labJobIds || []), jobDoc._id]));
      tx = tx.patch(invoice.id, (p: Patch) => p.set({ labJobIds, updatedAt: new Date().toISOString() }));
    }
    await tx.commit();
    const newJob = formatDoc(jobDoc);

    return NextResponse.json({ success: true, data: newJob });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
