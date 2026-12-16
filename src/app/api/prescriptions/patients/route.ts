import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

/**
 * Patient database: one row per person who has at least one prescription,
 * with their visit count, first and last prescription dates and the latest
 * prescription id. Patients are customers, or the "for someone else" names
 * recorded on a prescription (grouped by customer + patient name).
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    const [prescriptions, customers] = await Promise.all([
      SanityStore.fetchAll('prescription'),
      SanityStore.fetchAll('customer'),
    ]);
    const customerById = new Map<string, any>();
    for (const c of customers) {
      customerById.set(String(c.id), c);
      if (c.customerCode) customerById.set(String(c.customerCode), c);
    }

    const rows = new Map<string, any>();
    for (const rx of prescriptions as any[]) {
      const customer = rx.customerId ? customerById.get(String(rx.customerId)) : null;
      const patientName = rx.patientName || customer?.fullName || customer?.name || 'Unknown';
      const key = `${rx.customerId || ''}|${String(patientName).toLowerCase()}`;
      const date = rx.prescriptionDate || rx.createdAt || '';
      const row = rows.get(key) || {
        key,
        customerId: rx.customerId || null,
        customerName: customer?.fullName || customer?.name || null,
        patientName,
        phone: rx.patientMobile || customer?.phone || '',
        gender: customer?.gender || null,
        ageYears: customer?.ageYears ?? null,
        dateOfBirth: rx.patientDob || customer?.dateOfBirth || null,
        prescriptionCount: 0,
        firstVisit: date,
        lastVisit: date,
        lastPrescriptionId: rx.id,
        lastPrescriptionNumber: rx.prescriptionNumber || null,
        lastDoctor: rx.doctorName || null,
      };
      row.prescriptionCount += 1;
      if (date && (!row.firstVisit || date < row.firstVisit)) row.firstVisit = date;
      if (date && (!row.lastVisit || date > row.lastVisit)) {
        row.lastVisit = date;
        row.lastPrescriptionId = rx.id;
        row.lastPrescriptionNumber = rx.prescriptionNumber || null;
        row.lastDoctor = rx.doctorName || null;
      }
      rows.set(key, row);
    }

    let data = Array.from(rows.values());
    if (search) {
      data = data.filter((r) => [r.patientName, r.customerName, r.phone, r.lastPrescriptionNumber].some((v) => String(v || '').toLowerCase().includes(search)));
    }
    data.sort((a, b) => String(b.lastVisit).localeCompare(String(a.lastVisit)));

    return NextResponse.json({ success: true, data, meta: { total: data.length } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
