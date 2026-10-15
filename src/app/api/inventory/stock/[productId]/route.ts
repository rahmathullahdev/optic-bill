import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ productId: string }> }
) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { productId } = await params;
    const product: any = await SanityStore.fetchOne('product', productId);

    if (!product) {
      return NextResponse.json(
        { success: false, message: 'Product not found' },
        { status: 404 }
      );
    }

    const availableQuantity = Number(product.stockQuantity ?? product.stock ?? 0);

    return NextResponse.json({
      success: true,
      data: {
        productId,
        availableQuantity,
        status: availableQuantity > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
