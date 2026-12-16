import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { messageWelcome } from '@/lib/messages/send';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { findCustomerByPhone, duplicatePhoneResponse } from '@/lib/customers/duplicates';
import { isDndNumber } from '@/lib/customers/dnd';
import { parsePaging, groqSlice, groqOrder, pagedMeta } from '@/lib/api/paging';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    const isActive = searchParams.get('isActive');
    const since = searchParams.get('since');
    const category = (searchParams.get('category') || '').trim();

    const filters: string[] = [];
    const params: Record<string, any> = {};

    if (search) {
      filters.push('(name match $search || fullName match $search || phone match $search || phone2 match $search || city match $search || email match $search || customerCode match $search)');
      params.search = `*${search}*`;
    }
    if (isActive === 'true') filters.push('isActive != false');
    if (isActive === 'false') filters.push('isActive == false');
    if (since) {
      const d = new Date(since);
      if (!Number.isNaN(d.getTime())) {
        filters.push('coalesce(createdAt, _createdAt) >= $since');
        params.since = d.toISOString();
      }
    }
    if (category) {
      filters.push('customerCategory == $category');
      params.category = category;
    }

    const paging = parsePaging(searchParams, 50);
    const order = groqOrder(
      searchParams.get('sort'),
      { createdAt: 'coalesce(createdAt, _createdAt)', updatedAt: 'coalesce(updatedAt, _updatedAt)', fullName: 'lower(coalesce(fullName, name))', phone: 'phone', loyaltyPoints: 'coalesce(loyaltyPoints, 0)' },
      '_createdAt desc'
    );
    const { data, total } = await SanityStore.fetchPaged('customer', filters.join(' && '), params, order, groqSlice(paging));
    return NextResponse.json({ success: true, data, meta: pagedMeta(total, paging) });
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
      ...(body.isDnd || (await isDndNumber(body.phone)) ? { isDnd: true, dndAt: new Date().toISOString(), dndByName: authGuard.fullName || authGuard.email } : {}),
    });

    messageWelcome(newCustomer);
    return NextResponse.json({ success: true, data: newCustomer });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
