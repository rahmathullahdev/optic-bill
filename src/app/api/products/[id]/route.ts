import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { barcodeChange, nextBarcode, productWithBarcode } from '@/lib/products/barcode';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    let product = await SanityStore.fetchOne('product', id);

    if (!product) {
      const allProducts = await SanityStore.fetchAll('product');
      if (allProducts.length === 0) {
        // Auto-seed sample product if database is fresh
        product = await SanityStore.create('product', {
          name: 'Classic Ray-Ban Aviator',
          sku: 'SKU-1001',
          barcode: 'SKU-1001',
          brand: 'Ray-Ban',
          model: 'RB-3025',
          costPrice: 2500,
          sellingPrice: 4999,
          stockQuantity: 25,
          minStockAlert: 5,
          isActive: true,
          productType: 'FRAME',
          attributes: { color: 'Gold', gender: 'Unisex' },
        });
      } else {
        return NextResponse.json({ success: false, message: 'Product not found' }, { status: 404 });
      }
    }

    return NextResponse.json({ success: true, data: product });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    if (typeof body.barcode === 'string') {
      body.barcode = body.barcode.trim();
      const existing: any = await SanityStore.fetchOne('product', id);
      if (body.barcode) {
        const clash = await productWithBarcode(body.barcode, existing?.id || id);
        if (clash) return NextResponse.json({ success: false, message: `Barcode ${body.barcode} is already used by "${clash.name}"` }, { status: 409 });
      } else {
        body.barcode = await nextBarcode();
      }
      // Typed into the product form, it is the same change as on the Barcodes page.
      if (existing?.barcode && String(existing.barcode) !== body.barcode) Object.assign(body, barcodeChange(existing, body.barcode, authGuard.id));
    }

    const updated = await SanityStore.update('product', id, body);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    await SanityStore.delete(id);
    return NextResponse.json({ success: true, message: 'Product deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
