import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { stockAt, stockFields } from '@/lib/inventory/stock';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const { productId, adjustmentType, quantity, notes, referenceId, newQuantity } = body;

    const id = String(productId);
    const product: any = await SanityStore.fetchOne('product', id);
    if (!product) {
      return NextResponse.json({ success: false, message: 'Product not found' }, { status: 404 });
    }

    const at = await requestBranch(req);
    const currentStock = stockAt(product, at);
    const qty = Number(quantity || 0);

    let calculatedStock = currentStock;
    const type = adjustmentType || 'ADJUSTMENT';

    if (adjustmentType === 'IN') {
      calculatedStock = currentStock + qty;
    } else if (adjustmentType === 'OUT') {
      calculatedStock = Math.max(0, currentStock - qty);
    } else if (typeof newQuantity !== 'undefined') {
      calculatedStock = Number(newQuantity);
    } else {
      calculatedStock = qty;
    }

    const diff = calculatedStock - currentStock;

    // Update product stock in Sanity
    await SanityStore.update('product', product.id, stockFields(product, { delta: diff, branch: at.branch }));

    // Create ledger movement record
    const movement = await SanityStore.create('inventoryMovement', {
      productId: product.id,
      productName: product.name,
      movementType: type,
      ...branchTag(at.branch),
      quantityChange: diff,
      quantity: Math.abs(diff),
      previousQuantity: currentStock,
      newQuantity: calculatedStock,
      notes: notes || 'Stock adjustment',
      referenceId: referenceId ? String(referenceId) : undefined,
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
      movementDate: new Date().toISOString(),
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku || '',
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        entry: movement,
        newStock: calculatedStock,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
