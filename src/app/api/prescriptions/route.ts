import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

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

    if (!body.prescriptionNumber) {
      body.prescriptionNumber = await nextDocumentNumber('prescription', 'RX', 1000);
    }

    const newPrescription = await SanityStore.create('prescription', {
      ...body,
      customerId: body.customerId ? String(body.customerId) : body.customerId,
      patientId: body.patientId ? String(body.patientId) : body.patientId,
      createdBy: authGuard.id,
      prescriptionDate: body.prescriptionDate || new Date().toISOString(),
    });

    return NextResponse.json({ success: true, data: newPrescription });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
