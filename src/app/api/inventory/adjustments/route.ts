import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const { productId, newQuantity, reason } = body;

    const product = await SanityStore.fetchOne('product', String(productId));
    if (!product) {
      return NextResponse.json({ success: false, message: 'Product not found' }, { status: 404 });
    }

    const previousQuantity = product.stockQuantity || 0;
    const diff = newQuantity - previousQuantity;

    await SanityStore.update('product', product.id, { stockQuantity: newQuantity });

    const movement = await SanityStore.create('inventoryMovement', {
      productId: product.id,
      productName: product.name,
      movementType: diff >= 0 ? 'ADJUSTMENT_ADD' : 'ADJUSTMENT_SUBTRACT',
      quantity: Math.abs(diff),
      previousQuantity,
      newQuantity,
      notes: reason || 'Stock adjustment',
    });

    return NextResponse.json({ success: true, data: movement });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
