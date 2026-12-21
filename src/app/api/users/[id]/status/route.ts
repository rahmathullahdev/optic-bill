import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse, forgetUserChecks } from '@/lib/auth';
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  const { id } = await params; const body = await req.json().catch(()=>({}));
  const data = await SanityStore.update('user', id, { isActive: Boolean(body.isActive) });
  // A deactivated user is locked out at once, not when the remembered check runs out.
  forgetUserChecks();
  return NextResponse.json({ success: true, data });
}
