import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  // Attribute definitions are catalog metadata read by the product form, so any
  // signed-in user may read them. Changing them is admin-only.
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const attributes = await SanityStore.fetchAll('productAttribute');
    return NextResponse.json({ success: true, data: attributes });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const newAttr = await SanityStore.create('productAttribute', body);
    return NextResponse.json({ success: true, data: newAttr });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
