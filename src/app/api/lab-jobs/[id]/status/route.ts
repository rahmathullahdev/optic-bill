import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { updateLabJob } from '@/lib/lab-jobs/update';

/** PUT /api/lab-jobs/:id/status { status } — same as PATCH /api/lab-jobs/:id, kept for older clients. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const result = await updateLabJob(id, { status: body.status }, authGuard.id);
    if ('error' in result) return NextResponse.json({ success: false, message: result.error }, { status: result.status });
    return NextResponse.json({ success: true, data: result.updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
