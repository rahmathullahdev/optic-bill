import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const adjustments = Array.isArray(body.adjustments) ? body.adjustments : [];

    const entries: any[] = [];
    const updatedStockSummary: Record<string, number> = {};
    let successCount = 0;
    let failedCount = 0;

    for (const item of adjustments) {
      try {
        const product: any = await SanityStore.fetchOne('product', String(item.productId));
        if (!product) {
          failedCount++;
          continue;
        }

        const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
        const qty = Number(item.quantity || 0);

        let newStock = currentStock;
        if (item.adjustmentType === 'IN') {
          newStock = currentStock + qty;
        } else if (item.adjustmentType === 'OUT') {
          newStock = Math.max(0, currentStock - qty);
        } else {
          newStock = qty;
        }

        const diff = newStock - currentStock;

        await SanityStore.update('product', product.id, {
          stockQuantity: newStock,
          stock: newStock,
        });

        const entry = await SanityStore.create('inventoryMovement', {
          productId: product.id,
          productName: product.name,
          movementType: item.adjustmentType || 'ADJUSTMENT',
          quantityChange: diff,
          quantity: Math.abs(diff),
          previousQuantity: currentStock,
          newQuantity: newStock,
          notes: item.notes || 'Bulk stock adjustment',
          referenceId: item.referenceId ? String(item.referenceId) : undefined,
          createdBy: authGuard.id,
          createdAt: new Date().toISOString(),
          movementDate: new Date().toISOString(),
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku || '',
          },
        });

        entries.push(entry);
        updatedStockSummary[product.id] = newStock;
        successCount++;
      } catch (itemErr) {
        console.error('Failed to adjust item:', item, itemErr);
        failedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        successCount,
        failedCount,
        entries,
        updatedStockSummary,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
