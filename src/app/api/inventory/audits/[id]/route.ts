import { NextResponse } from 'next/server';
import type { Patch } from '@sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { auditFields, auditSchema } from '@/lib/inventory/stock-audit';

type Context = { params: Promise<{ id: string }> };
const refuse = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
const FINISHED = 'This count was already posted, maybe from another screen';

export async function GET(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const audit = await SanityStore.fetchOne('stockAudit', (await params).id);
    return audit ? NextResponse.json({ success: true, data: audit }) : refuse('Stock count not found', 404);
  } catch (error: any) {
    return refuse(error.message, 500);
  }
}

/**
 * Saves more of a count, or closes it with `post`. Closing comes before the
 * stock is changed, so a count open on two screens goes into stock only once.
 * `reopen` keeps the lines that could not be posted for another try.
 */
export async function PUT(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = auditSchema.safeParse(body);
    if (!parsed.success) return refuse(parsed.error.issues[0].message, 400);
    const { data: [audit] } = await SanityStore.fetchPaged<any>('stockAudit', '_id == $id', { id: (await params).id }, 'order(_createdAt desc)', '[0...1]', '{ ..., "rev": _rev }');
    if (!audit) return refuse('Stock count not found', 404);
    const reopen = body.reopen === true && audit.savedBy === auth.id;
    if (audit.status !== 'DRAFT' && !reopen) return refuse(FINISHED, 409);
    const fields = { ...auditFields(parsed.data, auth), updatedAt: new Date().toISOString() };
    await SanityStore.transaction().patch(audit.id, (p: Patch) => p.ifRevisionId(audit.rev).set(fields)).commit();
    return NextResponse.json({ success: true, data: { ...audit, ...fields } });
  } catch (error: any) {
    if (error?.statusCode === 409) return refuse('Someone else just saved this count. Open it again to see the latest.', 409);
    return refuse(error.message, 500);
  }
}

/** Throws away a count that was not posted. */
export async function DELETE(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const audit: any = await SanityStore.fetchOne('stockAudit', (await params).id);
    if (!audit) return refuse('Stock count not found', 404);
    if (audit.status !== 'DRAFT') return refuse('A posted count is kept for the record', 409);
    await SanityStore.delete(audit.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return refuse(error.message, 500);
  }
}
