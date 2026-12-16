import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { findOrCreateCustomer } from '@/lib/customers/duplicates';

/** Lists appointments for a day or a date range, optionally by status or customer. */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const date = searchParams.get('date');
    const from = searchParams.get('from') || (date ? `${date}T00:00:00` : null);
    const to = searchParams.get('to') || (date ? `${date}T23:59:59` : null);
    const status = searchParams.get('status');
    const customerId = searchParams.get('customerId');

    const filters: string[] = [];
    const params: Record<string, any> = {};
    if (from) {
      filters.push('scheduledAt >= $from');
      params.from = new Date(from).toISOString();
    }
    if (to) {
      filters.push('scheduledAt <= $to');
      params.to = new Date(to).toISOString();
    }
    if (status && status !== 'all') {
      filters.push('status == $status');
      params.status = status.toUpperCase();
    }
    if (customerId) {
      filters.push('customerId == $customerId');
      params.customerId = customerId;
    }
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    let rows = await SanityStore.fetchAll('appointment', filters.join(' && '), params);
    if (search) {
      rows = rows.filter((a: any) => [a.appointmentNumber, a.customerName, a.customerPhone, a.doctorName, a.notes].some((v) => String(v || '').toLowerCase().includes(search)));
    }
    rows.sort((a: any, b: any) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)));
    return NextResponse.json({ success: true, data: rows });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Books an appointment for an existing customer or a new one given inline. */
export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const scheduledAt = new Date(body.scheduledAt || '');
    if (Number.isNaN(scheduledAt.getTime())) {
      return NextResponse.json({ success: false, message: 'Appointment date and time are required' }, { status: 400 });
    }

    let customerId = body.customerId ? String(body.customerId) : '';
    let customerName = body.customerName ? String(body.customerName) : '';
    let customerPhone = body.customerPhone ? String(body.customerPhone) : '';
    if (!customerId && body.customer) {
      let customer: any;
      try {
        ({ customer } = await findOrCreateCustomer(body.customer, authGuard.id));
      } catch (e: any) {
        return NextResponse.json({ success: false, message: e.message }, { status: 400 });
      }
      customerId = String(customer.id);
      customerName = customer.fullName || customer.name || customerName;
      customerPhone = customer.phone || customerPhone;
    }
    if (customerId && (!customerName || !customerPhone)) {
      const c = await SanityStore.fetchOne('customer', customerId);
      if (c) {
        customerName = customerName || c.fullName || c.name || '';
        customerPhone = customerPhone || c.phone || '';
      }
    }
    if (!customerId && !customerName) {
      return NextResponse.json({ success: false, message: 'Customer is required' }, { status: 400 });
    }

    const appointmentNumber = await nextDocumentNumber('appointment', 'APT', 1000);
    const appointment = await SanityStore.create('appointment', {
      appointmentNumber,
      ...branchTag((await requestBranch(req)).branch),
      customerId: customerId || null,
      customerName,
      customerPhone,
      scheduledAt: scheduledAt.toISOString(),
      durationMinutes: Number(body.durationMinutes) || 20,
      purpose: String(body.purpose || 'EYE_TEST'),
      doctorName: body.doctorName ? String(body.doctorName) : '',
      doctorRegistrationNumber: body.doctorRegistrationNumber ? String(body.doctorRegistrationNumber) : '',
      notes: String(body.notes || ''),
      status: 'SCHEDULED',
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ success: true, data: appointment }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
