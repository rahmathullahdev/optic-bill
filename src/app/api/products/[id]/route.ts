import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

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
