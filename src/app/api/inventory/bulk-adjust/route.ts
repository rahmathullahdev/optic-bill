import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { stockAt, stockFields } from '@/lib/inventory/stock';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const adjustments = Array.isArray(body.adjustments) ? body.adjustments : [];

    const at = await requestBranch(req);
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

        const currentStock = stockAt(product, at);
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

        await SanityStore.update('product', product.id, stockFields(product, { delta: diff, branch: at.branch }));

        const entry = await SanityStore.create('inventoryMovement', {
          productId: product.id,
          productName: product.name,
          movementType: item.adjustmentType || 'ADJUSTMENT',
          ...branchTag(at.branch),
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
