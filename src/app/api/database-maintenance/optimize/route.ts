import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function POST(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  return NextResponse.json({ success: true, message: 'Database maintenance completed. Sanity manages storage automatically.' });
}
