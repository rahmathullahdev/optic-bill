import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const { productId, newQuantity, quantity, adjustmentType, reason, reasonCode, source } = body;

    const product: any = await SanityStore.fetchOne('product', String(productId));
    if (!product) {
      return NextResponse.json({ success: false, message: 'Product not found' }, { status: 404 });
    }

    const previousQuantity = Number(product.stockQuantity ?? product.stock ?? 0);
    const type = String(adjustmentType || 'ADJUSTMENT').toUpperCase();

    let nextQuantity: number;
    if (newQuantity !== undefined && newQuantity !== null && newQuantity !== '') {
      nextQuantity = Math.max(0, Number(newQuantity));
    } else {
      const rawQty = Number(quantity) || 0;
      const delta = Math.abs(rawQty);
      nextQuantity =
        type === 'IN'
          ? previousQuantity + delta
          : type === 'OUT'
            ? Math.max(0, previousQuantity - delta)
            : Math.max(0, previousQuantity + rawQty);
    }

    const diff = nextQuantity - previousQuantity;
    const movementType = type === 'IN' ? 'ADJUSTMENT_ADD' : type === 'OUT' ? 'ADJUSTMENT_SUBTRACT' : diff >= 0 ? 'ADJUSTMENT_ADD' : 'ADJUSTMENT_SUBTRACT';

    await SanityStore.update('product', product.id, { stockQuantity: nextQuantity, stock: nextQuantity });

    const entry = await SanityStore.create('inventoryMovement', {
      productId: product.id,
      productName: product.name,
      movementType,
      quantity: Math.abs(diff),
      previousQuantity,
      newQuantity: nextQuantity,
      referenceId: body.referenceId || null,
      notes: reason || 'Stock adjustment',
      // Machine-readable reason (damage, loss, expired, correction...) so reports
      // need not parse the free-text note.
      reasonCode: reasonCode ? String(reasonCode).toLowerCase() : null,
      source: source ? String(source).toUpperCase() : null,
      movementDate: new Date().toISOString(),
      createdBy: authGuard.id,
    });

    return NextResponse.json({ success: true, data: { entry, newStock: nextQuantity } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
