import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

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

import { nextDocumentNumber } from '@/lib/sanity/documentNumber';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    if (!body.name || !body.phone) {
      return NextResponse.json({ success: false, message: 'Name and phone are required' }, { status: 400 });
    }

    if (!body.customerCode) {
      body.customerCode = await nextDocumentNumber('customer', 'CUST', 1000);
    }

    const newCustomer = await SanityStore.create('customer', {
      ...body,
      balance: body.balance || 0,
      totalPurchases: body.totalPurchases || 0,
      loyaltyPoints: body.loyaltyPoints || 0,
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, data: newCustomer });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
