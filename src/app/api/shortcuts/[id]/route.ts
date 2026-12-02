import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  try {
    const { id } = await params;
    const row: any = await SanityStore.fetchOne('shortcut', id); if (row?.id) await SanityStore.delete(row.id);
    return NextResponse.json({ success: true });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}

