import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { barcodeStatus } from '@/lib/products/barcode';

/**
 * Product-level barcode register. Every product carries one barcode; its
 * lifecycle is PENDING_PRINT -> PRINTED -> CONFIRMED (sticker checked on the
 * shelf). `status=ACTIVE` is kept for older callers and means printed or confirmed;
 * `status=EDITED` lists products whose barcode number was changed, whatever their stage.
 */
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { searchParams } = new URL(req.url);
  const status = (searchParams.get('status') || '').toUpperCase();
  const search = (searchParams.get('search') || '').trim().toLowerCase();
  const categoryId = searchParams.get('categoryId') || '';
  const products = await SanityStore.fetchAll<any>('product', 'defined(barcode) && barcode != "" && barcodeNotRequired != true && unitBarcodes != true');
  const rows = products.map((p: any) => ({
    id: String(p.id),
    barcode: p.barcode,
    barcodeString: p.barcode,
    productName: p.name,
    sku: p.sku,
    categoryId: String(p.categoryId || ''),
    category: p.category || p.categoryName || '',
    brand: p.brand || p.attributes?.brand || '',
    sellingPrice: Number(p.sellingPrice ?? p.price ?? 0) || 0,
    mrp: Number(p.mrp ?? 0) || 0,
    stockQuantity: Number(p.stockQuantity ?? p.stock ?? 0) || 0,
    barcodePrinted: Boolean(p.barcodePrinted),
    barcodePrintedAt: p.barcodePrintedAt || null,
    barcodeConfirmedAt: p.barcodeConfirmedAt || null,
    barcodeUpdatedAt: p.barcodeUpdatedAt || null,
    previousBarcode: p.previousBarcode || null,
    createdAt: p.createdAt || p._createdAt || null,
    status: barcodeStatus(p),
  })).filter((b: any) => {
    if (status === 'ACTIVE') { if (b.status === 'PENDING_PRINT') return false; }
    else if (status === 'EDITED') { if (!b.previousBarcode) return false; }
    else if (status && b.status !== status) return false;
    if (categoryId && categoryId !== 'all' && b.categoryId !== categoryId && b.categoryId !== `category.${categoryId}`) return false;
    if (search && ![b.barcode, b.productName, b.sku, b.brand].some((v) => String(v || '').toLowerCase().includes(search))) return false;
    return true;
  });
  const newest = status === 'EDITED' ? 'barcodeUpdatedAt' : 'createdAt';
  rows.sort((a: any, b: any) => String(b[newest] || '').localeCompare(String(a[newest] || '')));
  const counts = { PENDING_PRINT: 0, PRINTED: 0, CONFIRMED: 0, EDITED: 0 } as Record<string, number>;
  products.forEach((p: any) => { counts[barcodeStatus(p)] += 1; if (p.previousBarcode) counts.EDITED += 1; });
  return NextResponse.json({ success: true, data: rows, meta: { counts } });
}
