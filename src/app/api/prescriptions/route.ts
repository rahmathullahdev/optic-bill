import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { findOrCreateCustomer } from '@/lib/customers/duplicates';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get('customerId');
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const sortBy = searchParams.get('sortBy') || 'date';
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit')) || 50));

    let filter = '';
    const params: Record<string, any> = {};

    if (customerId) {
      filter = `customerId == $customerId`;
      params.customerId = customerId;
    }

    let prescriptions = await SanityStore.fetchAll('prescription', filter, params);
    if (search) {
      prescriptions = prescriptions.filter((p: any) =>
        [p.prescriptionNumber, p.patientName, p.doctorName, p.notes].some((v) =>
          String(v || '').toLowerCase().includes(search)
        )
      );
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

    if (!rest.prescriptionNumber) {
      rest.prescriptionNumber = await nextDocumentNumber('prescription', 'RX', 1000);
    }

    const newPrescription = await SanityStore.create('prescription', {
      ...rest,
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
