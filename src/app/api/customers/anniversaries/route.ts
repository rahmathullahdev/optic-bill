import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { celebrating } from '@/lib/customers/celebrations';

/** Customers with an anniversary in a month or between two dates. */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const customers = await SanityStore.fetchAllCached<any>('customer');
    return NextResponse.json({ success: true, data: celebrating(customers, (c) => c.anniversaryDate || c.anniversary, new URL(req.url).searchParams) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
