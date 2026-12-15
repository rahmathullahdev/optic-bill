import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { findCustomerByPhone, duplicatePhoneResponse } from '@/lib/customers/duplicates';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search');

    let filter = '';
    const params: Record<string, any> = {};

    if (search) {
      filter = `(name match $search || phone match $search || email match $search || customerCode match $search)`;
      params.search = `*${search}*`;
    }

    const customers = await SanityStore.fetchAll('customer', filter, params);
    return NextResponse.json({ success: true, data: customers });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    const name = body.fullName || body.name;
    if (!name || !body.phone) {
      return NextResponse.json({ success: false, message: 'Name and phone are required' }, { status: 400 });
    }

    // One customer per mobile number. The 409 carries the existing record so
    // callers (checkout, prescription) can simply select it instead.
    const duplicate = await findCustomerByPhone(body.phone);
    if (duplicate) return duplicatePhoneResponse(duplicate);

    if (!body.customerCode) {
      body.customerCode = await nextDocumentNumber('customer', 'CUST', 1000);
    }

    const newCustomer = await SanityStore.create('customer', {
      ...body,
      name,
      fullName: name,
      balance: Number(body.balance) || 0,
      totalPurchases: Number(body.totalPurchases) || 0,
      loyaltyPoints: Number(body.loyaltyPoints) || 0,
      isActive: body.isActive ?? true,
      createdBy: authGuard.id,
    });

    return NextResponse.json({ success: true, data: newCustomer });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
