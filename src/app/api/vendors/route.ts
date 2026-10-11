import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const vendors = await SanityStore.fetchAll('vendor');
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

    const newVendor = await SanityStore.create('vendor', {
      ...body,
      balance: body.balance || 0,
    });

    return NextResponse.json({ success: true, data: newVendor });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
