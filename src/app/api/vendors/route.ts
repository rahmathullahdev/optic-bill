import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { vendorBalances } from '@/lib/vendors/ledger';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim();
    let filter = '';
    const params: Record<string, any> = {};
    if (search) {
      filter = '(name match $search || companyName match $search || contactPerson match $search || phone match $search || gstNumber match $search || code match $search)';
      params.search = `*${search}*`;
    }
    const withBalance = searchParams.get('withBalance') === '1';
    const [vendors, balances] = await Promise.all([SanityStore.fetchAll('vendor', filter, params), withBalance ? vendorBalances() : null]);
    if (balances) {
      for (const v of vendors) {
        const b = balances.get(String(v.id));
        if (b) Object.assign(v, { payable: b.balance, purchasesTotal: b.purchases, paidTotal: b.payments, returnsTotal: b.returns, lastPurchaseAt: b.lastPurchaseAt, lastPaymentAt: b.lastPaymentAt });
      }
    }
    return NextResponse.json({ success: true, data: vendors });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    if (!body.code) {
      const vendors = await SanityStore.fetchAll('vendor');
      body.code = `VEND-${100 + vendors.length + 1}`;
    }

    if (!String(body.name || body.companyName || '').trim()) {
      return NextResponse.json({ success: false, message: 'Supplier name is required' }, { status: 400 });
    }
    if (body.gstNumber) body.gstNumber = String(body.gstNumber).trim().toUpperCase();

    const newVendor = await SanityStore.create('vendor', {
      ...body,
      name: String(body.name || body.companyName).trim(),
      isActive: body.isActive ?? true,
      balance: body.balance || 0,
      createdBy: authGuard.id,
    });

    return NextResponse.json({ success: true, data: newVendor });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
