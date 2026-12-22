import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, reportBranch, requestBranch } from '@/lib/branches';
import { findOrCreateCustomer } from '@/lib/customers/duplicates';
import { testHasDetails, RX_DETAILS_REQUIRED, powerIssues, normalizeTest, RX_POWER_INVALID } from '@/lib/prescriptions/power';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get('customerId');
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const doctor = (searchParams.get('doctor') || '').trim().toLowerCase();
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const sortBy = searchParams.get('sortBy') || 'date';
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit')) || 50));

    let filter = '';
    const params: Record<string, any> = {};

    if (customerId) {
      filter = `customerId == $customerId`;
      params.customerId = customerId;
    }

    const [{ only }, all] = await Promise.all([reportBranch(req), SanityStore.fetchAll<any>('prescription', filter, params)]);
    let prescriptions = all.filter(only);

    // Older records carry only customerId; fill the customer's name and mobile
    // from the customer document so lists never show a raw id.
    const missing = prescriptions.some((p: any) => p.customerId && (!p.customerName || !p.customerPhone));
    if (missing) {
      const customers = (await SanityStore.fetchAllCached('customer')) as any[];
      const byId = new Map<string, any>();
      for (const c of customers) {
        byId.set(String(c.id), c);
        if (c.customerCode) byId.set(String(c.customerCode), c);
      }
      prescriptions = prescriptions.map((p: any) => {
        const c = p.customerId ? byId.get(String(p.customerId)) : null;
        return c ? { ...p, customerName: p.customerName || c.fullName || c.name || '', customerPhone: p.customerPhone || c.phone || '' } : p;
      });
    }

    if (search) {
      prescriptions = prescriptions.filter((p: any) =>
        [p.prescriptionNumber, p.patientName, p.patientMobile, p.customerName, p.customerPhone, p.doctorName, p.notes].some((v) =>
          String(v || '').toLowerCase().includes(search)
        )
      );
    }
    if (doctor) {
      prescriptions = prescriptions.filter((p: any) => String(p.doctorName || '').toLowerCase() === doctor);
    }
    if (from || to) {
      const start = from ? new Date(from).getTime() : -Infinity;
      const end = to ? new Date(to).getTime() : Infinity;
      prescriptions = prescriptions.filter((p: any) => {
        const t = new Date(p.prescriptionDate || p.createdAt || 0).getTime();
        return t >= start && t <= end;
      });
    }

    if (sortBy === 'patient') {
      prescriptions.sort((a: any, b: any) => String(a.patientName || '').localeCompare(String(b.patientName || '')));
    } else {
      prescriptions.sort((a: any, b: any) =>
        String(b.prescriptionDate || b.createdAt || '').localeCompare(String(a.prescriptionDate || a.createdAt || ''))
      );
    }

    const totalRecords = prescriptions.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
    const paged = prescriptions.slice((page - 1) * limit, page * limit);

    return NextResponse.json({
      success: true,
      data: paged,
      meta: { totalRecords, totalPages, currentPage: page, pageSize: limit },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    // No readings, no prescription: refuse before a walk-in customer is created (Bug 19).
    if (!Array.isArray(body.tests) || !body.tests.some(testHasDetails)) {
      return NextResponse.json({ success: false, message: RX_DETAILS_REQUIRED }, { status: 400 });
    }
    // Letters in a power box, or a distance row without SPH/CYL/AXIS, are refused (Bugs 21, 22).
    const bad = body.tests.flatMap(powerIssues);
    if (bad.length) {
      return NextResponse.json({ success: false, message: RX_POWER_INVALID + bad[0].message }, { status: 400 });
    }
    body.tests = body.tests.filter(testHasDetails).map(normalizeTest);

    // Walk-in flow: the form sends the customer's details instead of an id.
    // Reuse the customer that owns this mobile number or create one.
    const { customer: inlineCustomer, ...rest } = body;
    let customerId = rest.customerId ? String(rest.customerId) : '';
    let customerCreated = false;
    if (!customerId && inlineCustomer) {
      const result = await findOrCreateCustomer(inlineCustomer, authGuard.id);
      customerId = String(result.customer.id);
      customerCreated = result.created;
    }
    if (!customerId) {
      return NextResponse.json({ success: false, message: 'A customer (id or name + mobile) is required' }, { status: 400 });
    }
    const customerDoc: any = await SanityStore.fetchOne('customer', customerId);
    if (customerDoc) {
      customerId = String(customerDoc.id);
      rest.customerName = customerDoc.fullName || customerDoc.name || rest.customerName || '';
      rest.customerPhone = customerDoc.phone || rest.customerPhone || '';
    }

    if (!rest.prescriptionNumber) {
      rest.prescriptionNumber = await nextDocumentNumber('prescription', 'RX', 1000);
    }

    const newPrescription = await SanityStore.create('prescription', {
      ...rest,
      ...branchTag((await requestBranch(req)).branch),
      customerId,
      patientId: rest.patientId ? String(rest.patientId) : rest.patientId,
      createdBy: authGuard.id,
      prescriptionDate: rest.prescriptionDate || new Date().toISOString(),
    });

    return NextResponse.json({ success: true, data: newPrescription, meta: { customerId, customerCreated } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
