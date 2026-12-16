import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

/** Confirm printed barcodes (sticker checked against the product); `all: true` confirms every printed one. */
export async function POST(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const body = await req.json().catch(() => ({}));
  const now = new Date().toISOString();
  let ids: string[] = Array.isArray(body.barcodeIds) ? body.barcodeIds.map(String) : [];
  if (body.all === true) {
    const printed = await SanityStore.fetchAll<any>('product', 'barcodePrinted == true && !defined(barcodeConfirmedAt)');
    ids = printed.map((p: any) => String(p.id));
  }
  if (ids.length === 0) return NextResponse.json({ success: false, message: 'Nothing to confirm' }, { status: 400 });
  const results = await Promise.allSettled(ids.map((id) => SanityStore.update('product', id, { barcodePrinted: true, barcodeConfirmedAt: now, barcodeConfirmedBy: auth.id })));
  const ok = results.filter((r) => r.status === 'fulfilled').length;
  return NextResponse.json({ success: true, data: { confirmed: ok, failed: ids.length - ok } });
}
