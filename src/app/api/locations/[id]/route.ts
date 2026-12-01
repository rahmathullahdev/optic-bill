import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { id } = await params; const loc = await SanityStore.fetchOne('location', id);
  if(!loc) return NextResponse.json({success:false,message:'Location not found'},{status:404});
  return NextResponse.json({success:true,data:loc});
}
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req,['ADMIN']); if (isAuthResponse(auth)) return auth;
  const { id } = await params; const body = await req.json().catch(()=>({}));
  const updated = await SanityStore.update('location', id, body);
  return NextResponse.json({success:true,data:updated});
}
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req,['ADMIN']); if (isAuthResponse(auth)) return auth;
  const { id } = await params; await SanityStore.delete(id);
  return NextResponse.json({success:true,message:'Location deleted'});
}
