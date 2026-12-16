import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { findOrCreateCustomer } from '@/lib/customers/duplicates';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const prescription = await SanityStore.fetchOne('prescription', id);
    if (!prescription) {
      return NextResponse.json({ success: false, message: 'Prescription not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: prescription });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const { customer: inlineCustomer, ...body } = await req.json();
    // Same walk-in rule as POST: details instead of an id → reuse or create.
    if (!body.customerId && inlineCustomer) {
      const result = await findOrCreateCustomer(inlineCustomer, authGuard.id);
      body.customerId = String(result.customer.id);
    }
    if (body.customerId) {
      const customerDoc: any = await SanityStore.fetchOne('customer', String(body.customerId));
      if (customerDoc) {
        body.customerId = String(customerDoc.id);
        body.customerName = customerDoc.fullName || customerDoc.name || '';
        body.customerPhone = customerDoc.phone || '';
      }
    }
    const updated = await SanityStore.update('prescription', id, body);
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
    return NextResponse.json({ success: true, message: 'Prescription deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
