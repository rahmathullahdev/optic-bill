import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { id } = await params; const body = await req.json().catch(()=>({}));
  return NextResponse.json({ success:true, data: await SanityStore.update('visitorLog', id, body) });
}
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req,['ADMIN']); if (isAuthResponse(auth)) return auth;
  const { id } = await params; await SanityStore.delete(id);
  return NextResponse.json({ success:true, message:'Deleted' });
}
