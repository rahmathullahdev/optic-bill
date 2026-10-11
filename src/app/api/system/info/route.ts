import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  return NextResponse.json({
    success: true,
    data: {
      version: '1.0.0',
      database: 'Sanity CMS Cloud',
      status: 'Active',
      licensedTo: 'Optics Store',
    },
  });
}
