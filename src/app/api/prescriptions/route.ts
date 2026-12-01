import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get('customerId');

    let filter = '';
    const params: Record<string, any> = {};

    if (customerId) {
      filter = `customerId == $customerId`;
      params.customerId = customerId;
    }

    const prescriptions = await SanityStore.fetchAll('prescription', filter, params);
    return NextResponse.json({ success: true, data: prescriptions });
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
