import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request, { params }: { params: Promise<{ customerId: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { customerId } = await params;
    const prescriptions = await SanityStore.fetchAll('prescription', `customerId == $customerId`, { customerId });
    return NextResponse.json({ success: true, data: prescriptions });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
