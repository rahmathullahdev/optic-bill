import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { findCustomerByPhone, duplicatePhoneResponse } from '@/lib/customers/duplicates';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const includePrescriptions = searchParams.get('includePrescriptions') === 'true';

    const customer = await SanityStore.fetchOne('customer', id);
    if (!customer) {
      return NextResponse.json({ success: false, message: 'Customer not found' }, { status: 404 });
    }

    if (includePrescriptions) {
      const [prescriptions, invoices] = await Promise.all([
        SanityStore.fetchAll('prescription', `customerId == $id`, { id }),
        SanityStore.fetchAll('invoice', `customerId == $id && status != "VOID" && status != "DRAFT"`, { id }),
      ]);
      customer.prescriptions = prescriptions;
      customer.prescriptionCount = prescriptions.length;
      const when = (inv: any) => Date.parse(inv.invoiceDate || inv.createdAt || '') || 0;
      customer.invoices = invoices.sort((a: any, b: any) => when(b) - when(a));
    }

    return NextResponse.json({ success: true, data: customer });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    const existing = await SanityStore.fetchOne('customer', id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Customer not found' }, { status: 404 });
    }

    if (body.phone) {
      const duplicate = await findCustomerByPhone(body.phone, existing.id);
      if (duplicate) return duplicatePhoneResponse(duplicate);
    }

    if (typeof body.isDnd === 'boolean' && body.isDnd !== !!existing.isDnd) {
      body.dndAt = body.isDnd ? new Date().toISOString() : null;
      body.dndByName = body.isDnd ? authGuard.fullName || authGuard.email : null;
    }

    const updated = await SanityStore.update('customer', existing.id, body);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    await SanityStore.delete(id);
    return NextResponse.json({ success: true, message: 'Customer deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
