import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const products = await SanityStore.fetchAll('product');
  const rows = products.filter((p:any) => p.barcode).map((p:any) => ({ id: String(p.id), barcode: p.barcode, productName: p.name, sku: p.sku, barcodePrinted: Boolean(p.barcodePrinted), status: p.barcodePrinted ? 'ACTIVE' : 'PENDING_PRINT' })).filter((b:any) => !status || b.status === status);
  return NextResponse.json({ success: true, data: rows });
}
