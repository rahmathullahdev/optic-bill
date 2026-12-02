import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

import { nextDocumentNumber } from '@/lib/sanity/documentNumber';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const purchases = await SanityStore.fetchAll('purchase');
    return NextResponse.json({ success: true, data: purchases });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const purchaseOrderNumber = await nextDocumentNumber('purchase', 'PO', 1000);

    const newPurchase = await SanityStore.create('purchase', {
      purchaseOrderNumber,
      purchaseDate: new Date().toISOString(),
      status: body.status || 'COMPLETED',
      ...body,
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
    });

    // Increase stock and update vendor totals only when purchase is not a draft
    if (String(newPurchase.status || 'COMPLETED').toUpperCase() !== 'DRAFT') {
      for (const item of body.items || []) {
        if (item.productId) {
          const product = await SanityStore.fetchOne('product', String(item.productId));
          if (product) {
            const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
            const qty = Number(item.quantity || 0);
            const newStock = currentStock + qty;
            await SanityStore.update('product', product.id, { stockQuantity: newStock, stock: newStock });

            await SanityStore.create('inventoryMovement', {
              productId: product.id,
              productName: product.name,
              movementType: 'PURCHASE',
              quantityChange: qty,
              quantity: qty,
              previousQuantity: currentStock,
              newQuantity: newStock,
              notes: `Purchase order ${purchaseOrderNumber}`,
              referenceId: purchaseOrderNumber,
              referenceType: 'PURCHASE',
              createdBy: authGuard.id,
              createdAt: new Date().toISOString(),
              movementDate: new Date().toISOString(),
              product: {
                id: product.id,
                name: product.name,
                sku: product.sku || '',
              },
            });
          }
        }
      }

      if (body.vendorId) {
        const vendor = await SanityStore.fetchOne('vendor', String(body.vendorId));
        if (vendor) {
          const total = Number(body.totalAmount || body.netAmount || 0);
          await SanityStore.update('vendor', vendor.id, {
            totalPurchases: (Number(vendor.totalPurchases) || 0) + total,
            lastPurchaseDate: new Date().toISOString(),
          });
        }
      }
    }

    return NextResponse.json({ success: true, data: newPurchase });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
