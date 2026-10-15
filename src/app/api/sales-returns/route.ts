import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

import { nextDocumentNumber } from '@/lib/sanity/documentNumber';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const returns = await SanityStore.fetchAll('salesReturn');
    return NextResponse.json({ success: true, data: returns });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const returnNumber = await nextDocumentNumber('return', 'RET', 1000);

    const newReturn = await SanityStore.create('salesReturn', {
      returnNumber,
      status: 'APPROVED',
      ...body,
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
    });

    // Restore returned stock and record inventory movement
    for (const item of body.items || []) {
      if (item.productId) {
        const product = await SanityStore.fetchOne('product', String(item.productId));
        if (product) {
          const currentStock = Number(product.stockQuantity || 0);
          const qty = Number(item.quantity || 0);
          const newStock = currentStock + qty;
          await SanityStore.update('product', product.id, { stockQuantity: newStock });

          await SanityStore.create('inventoryMovement', {
            productId: product.id,
            productName: product.name,
            movementType: 'RETURN',
            quantityChange: qty,
            quantity: qty,
            previousQuantity: currentStock,
            newQuantity: newStock,
            notes: `Sales return ${returnNumber}`,
            referenceId: returnNumber,
            referenceType: 'RETURN',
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

    return NextResponse.json({ success: true, data: newReturn });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
