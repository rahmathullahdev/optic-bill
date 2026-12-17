import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { barcodeStatus } from '@/lib/products/barcode';
import { dayKey } from '@/lib/dates';
import { sameCategoryId } from '@/lib/category-id';

/**
 * Product-level barcode register. Every product carries one barcode; its
 * lifecycle is PENDING_PRINT -> PRINTED -> CONFIRMED (sticker checked on the
 * shelf). `status=ACTIVE` is kept for older callers and means printed or confirmed;
 * `from`/`to` (YYYY-MM-DD) use the date the list shows, `vendorId` keeps what a supplier sent, and `sort` is barcode,
 * price-asc, price-desc or name.
 * `status=EDITED` lists products whose barcode number was changed, whatever their stage.
 */
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { searchParams } = new URL(req.url);
  const status = (searchParams.get('status') || '').toUpperCase();
  const search = (searchParams.get('search') || '').trim().toLowerCase();
  const categoryId = searchParams.get('categoryId') || '';
  const vendorId = searchParams.get('vendorId') || '';
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  const sort = searchParams.get('sort') || '';
  // Which bills brought each product in, needed only to look up by supplier or by what was typed.
  const bills = vendorId || search ? await SanityStore.fetchAll<any>('purchase', '!(coalesce(status, "") in ["DRAFT", "CANCELLED"])') : [];
  const boughtOn = new Map<string, any[]>();
  for (const b of bills) for (const i of b.items || []) { const id = String(i.productId || ''); boughtOn.set(id, [...(boughtOn.get(id) || []), b]); }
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
    trayNo: p.trayNo || '',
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
  })).map((b: any) => ({
    ...b,
    // The date the list shows: when it was edited, confirmed, printed or added.
    date: status === 'EDITED' ? b.barcodeUpdatedAt : b.status === 'CONFIRMED' ? b.barcodeConfirmedAt || b.barcodePrintedAt || b.createdAt : b.status === 'PRINTED' ? b.barcodePrintedAt || b.createdAt : b.createdAt,
  })).filter((b: any) => {
    if (status === 'ACTIVE') { if (b.status === 'PENDING_PRINT') return false; }
    else if (status === 'EDITED') { if (!b.previousBarcode) return false; }
    else if (status && b.status !== status) return false;
    if (categoryId && categoryId !== 'all' && !sameCategoryId(b.categoryId, categoryId)) return false;
    const on = boughtOn.get(b.id) || [];
    if (vendorId && !on.some((x) => String(x.vendorId || x.supplierId || '') === vendorId)) return false;
    if (from || to) {
      const day = b.date ? dayKey(new Date(b.date)) : '';
      if (!day || (from && day < from) || (to && day > to)) return false;
    }
    if (search && ![b.barcode, b.productName, b.sku, b.brand, b.trayNo, ...on.flatMap((x) => [x.billNumber, x.challanNumber, x.purchaseOrderNumber])].some((v) => String(v || '').toLowerCase().includes(search))) return false;
    return true;
  });
  const newest = status === 'EDITED' ? 'barcodeUpdatedAt' : 'createdAt';
  rows.sort((a: any, b: any) => String(b[newest] || '').localeCompare(String(a[newest] || '')));
  if (sort === 'barcode') rows.sort((a: any, b: any) => String(a.barcode).localeCompare(String(b.barcode), undefined, { numeric: true }));
  if (sort === 'name') rows.sort((a: any, b: any) => String(a.productName || '').localeCompare(String(b.productName || '')));
  if (sort === 'price-asc') rows.sort((a: any, b: any) => a.sellingPrice - b.sellingPrice);
  if (sort === 'price-desc') rows.sort((a: any, b: any) => b.sellingPrice - a.sellingPrice);
  const counts = { PENDING_PRINT: 0, PRINTED: 0, CONFIRMED: 0, EDITED: 0 } as Record<string, number>;
  products.forEach((p: any) => { counts[barcodeStatus(p)] += 1; if (p.previousBarcode) counts.EDITED += 1; });
  return NextResponse.json({ success: true, data: rows, meta: { counts } });
}
