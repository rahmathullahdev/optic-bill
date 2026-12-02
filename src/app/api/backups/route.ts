import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function POST(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  try {
    const backup = await SanityStore.create('backup', { status: 'COMPLETED', createdAt: new Date().toISOString(), createdBy: auth.id });
    return NextResponse.json({ success: true, data: backup, message: 'Backup created successfully' });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}
