import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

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
    const all = await SanityStore.fetchAll('salesReturn');
    const returnNumber = `RET-${1000 + all.length + 1}`;

    // Restore returned stock
    for (const item of body.items || []) {
      if (item.productId) {
        const product = await SanityStore.fetchOne('product', String(item.productId));
        if (product) {
          const newStock = (product.stockQuantity || 0) + Number(item.quantity || 0);
          await SanityStore.update('product', product.id, { stockQuantity: newStock });
        }
      }
    }

    const newReturn = await SanityStore.create('salesReturn', {
      returnNumber,
      status: 'APPROVED',
      ...body,
    });

    return NextResponse.json({ success: true, data: newReturn });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
