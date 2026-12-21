import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { forgetBranches, loadBranches } from '@/lib/branches';

export async function GET(req: Request) {
  // Readable by every signed-in user: BranchSelector loads this on app shell
  // mount so cashiers can pick their branch. Creating branches is admin-only.
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const activeOnly = new URL(req.url).searchParams.get('isActive') === 'true';
    const branches = await loadBranches();
    return NextResponse.json({ success: true, data: branches.filter((b) => b.isActive || !activeOnly) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const newLoc = await SanityStore.create('location', {
      ...body,
      isActive: body.isActive ?? true,
    });
    forgetBranches();
    return NextResponse.json({ success: true, data: newLoc });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
