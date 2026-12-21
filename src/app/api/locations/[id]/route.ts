import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { forgetBranches, loadBranches } from '@/lib/branches';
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
  forgetBranches();
  return NextResponse.json({success:true,data:updated});
}
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req,['ADMIN']); if (isAuthResponse(auth)) return auth;
  const { id } = await params;
  const refuse = (message: string) => NextResponse.json({ success: false, message }, { status: 409 });
  // Read afresh: which branch is the main one must not come from a remembered list here.
  forgetBranches();
  const branches = await loadBranches();
  const branch = branches.find((b) => b.id === id);
  if (!branch) return NextResponse.json({ success: false, message: 'Branch not found' }, { status: 404 });
  if (branch.isMain && branches.length > 1) return refuse('This is the main branch: older bills and stock belong to it. Rename it instead.');
  if (await SanityStore.findWhere('invoice', 'branchId == $id', { id })) return refuse('This branch has bills. Switch it to inactive instead of deleting it.');
  if (branch.stockKey && (await SanityStore.fetchAll<any>('product', 'defined(branchStock)')).some((p) => Number(p.branchStock?.[branch.stockKey!]) > 0)) return refuse('This branch still has stock. Transfer it to another branch first.');
  await SanityStore.delete(id);
  forgetBranches();
  return NextResponse.json({success:true,message:'Location deleted'});
}
