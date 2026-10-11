import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;

  return NextResponse.json({
    success: true,
    data: {
      id: auth.id,
      email: auth.email,
      role: auth.role,
      name: auth.fullName || 'User',
    },
  });
}