import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { SanityStore } from '@/lib/sanity/db';

/** DELETE: the key stops working at once. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const key = await SanityStore.fetchOne<any>('apiKey', (await params).id);
    if (!key) return NextResponse.json({ success: false, message: 'Key not found' }, { status: 404 });
    if (!key.revokedAt) await SanityStore.update('apiKey', key.id, { revokedAt: new Date().toISOString(), revokedBy: auth.id });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
