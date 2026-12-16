import { NextResponse } from 'next/server';
import { nextBarcode } from '@/lib/products/barcode';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

async function bulkCreate(req: Request, type: string, prefix: string, mapRow: (r:any)=>any) {
  const auth = await requireAuth(req,['ADMIN']); if (isAuthResponse(auth)) return auth;
  const body = await req.json().catch(()=>({}));
  const rows = Array.isArray(body.rows) ? body.rows : Array.isArray(body.items) ? body.items : [];
  let created = 0; const errors:any[]=[];
  for (const row of rows) {
    try { await SanityStore.create(type, await mapRow(row)); created++; } catch(e:any){ errors.push(e.message); }
  }
  return NextResponse.json({ success:true, data:{ created, failed: errors.length, errors }});
}

export async function POST(req: Request) { return bulkCreate(req,'product','SKU', async (r)=>({ ...r, sku: r.sku || await nextDocumentNumber('product-sku','SKU',1000), barcode: String(r.barcode || '').trim() || await nextBarcode(), stockQuantity: Number(r.stockQuantity ?? r.stock ?? r.initialStock ?? 0), isActive: r.isActive ?? true, createdFrom: String(r.createdFrom || 'IMPORT').toUpperCase() })); }
