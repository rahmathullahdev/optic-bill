import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { productWithBarcode } from '@/lib/products/barcode';

/** Change a product's barcode number (e.g. to the maker's printed code); the old one is kept for lookups. */
export async function POST(req: Request) {
  const auth = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']); if (isAuthResponse(auth)) return auth;
  const parsed = z.object({ productId: z.string().min(1), barcode: z.string().trim().min(3).max(64) }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ success: false, message: 'Product and a barcode of 3-64 characters are required' }, { status: 400 });
  const { productId, barcode } = parsed.data;
  const product: any = await SanityStore.fetchOne('product', productId);
  if (!product) return NextResponse.json({ success: false, message: 'Product not found' }, { status: 404 });
  if (String(product.barcode || '') === barcode) return NextResponse.json({ success: true, data: { id: productId, barcode } });
  const clash = await productWithBarcode(barcode, productId);
  if (clash) return NextResponse.json({ success: false, message: `Barcode ${barcode} is already used by "${clash.name}"` }, { status: 409 });
  const now = new Date().toISOString();
  await SanityStore.update('product', productId, {
    barcode,
    previousBarcode: product.barcode || null,
    barcodeUpdatedAt: now,
    barcodeUpdatedBy: auth.id,
    // A new number needs a new sticker.
    barcodePrinted: false,
    barcodePrintedAt: null,
    barcodeConfirmedAt: null,
  });
  return NextResponse.json({ success: true, data: { id: productId, barcode, previousBarcode: product.barcode || null } });
}
