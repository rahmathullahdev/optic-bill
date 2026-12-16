import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const logs = await SanityStore.fetchAll('visitorLog');
  return NextResponse.json({ success:true, data: logs });
}
export async function POST(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const body = await req.json().catch(()=>({}));
  const log = await SanityStore.create('visitorLog', { ...body, ...branchTag((await requestBranch(req)).branch), logDate: body.logDate || new Date().toISOString(), createdBy: auth.id });
  return NextResponse.json({ success:true, data: log });
}
