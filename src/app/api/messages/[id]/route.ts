import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { SanityStore } from '@/lib/sanity/db';

/** PATCH { status: "SENT" | "DISMISSED" }: someone sent it by hand, or it is not needed. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
  try {
    const { status } = await req.json().catch(() => ({}));
    if (status !== 'SENT' && status !== 'DISMISSED') return fail('Choose sent or not needed', 400);
    const message = await SanityStore.fetchOne<any>('message', (await params).id);
    if (!message || (auth.role !== 'ADMIN' && String(message.event).startsWith('OWNER'))) return fail('Message not found', 404);
    if (message.status === 'SENT') return NextResponse.json({ success: true, data: message });
    const by = { sentBy: auth.id, sentByName: auth.fullName || auth.email };
    const updated = await SanityStore.update('message', message.id, status === 'SENT' ? { status, ...by, sentAt: new Date().toISOString() } : { status, ...by });
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
