import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function POST(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const body = await req.json().catch(()=>({}));
  const ids = Array.isArray(body.barcodeIds) ? body.barcodeIds : [];
  await Promise.allSettled(ids.map((id:string) => SanityStore.update('product', String(id), { barcodePrinted: true, barcodePrintedAt: new Date().toISOString() })));
  return NextResponse.json({ success: true, message: `${ids.length} barcodes marked as printed` });
}
