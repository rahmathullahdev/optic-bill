import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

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
    const purchases = await SanityStore.fetchAll('purchase');
    const purchaseOrderNumber = `PO-${1000 + purchases.length + 1}`;

    // Increase stock for purchased items
    for (const item of body.items || []) {
      if (item.productId) {
        const product = await SanityStore.fetchOne('product', String(item.productId));
        if (product) {
          const newStock = (product.stockQuantity || 0) + Number(item.quantity || 0);
          await SanityStore.update('product', product.id, { stockQuantity: newStock });
        }
      }
    }

    const newPurchase = await SanityStore.create('purchase', {
      purchaseOrderNumber,
      purchaseDate: new Date().toISOString(),
      status: body.status || 'COMPLETED',
      ...body,
    });

    return NextResponse.json({ success: true, data: newPurchase });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
