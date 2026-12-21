import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const products = await SanityStore.fetchAllCached('product');
    const movements = await SanityStore.fetchAllCached('inventoryMovement');

    return NextResponse.json({
      success: true,
      data: {
        products,
        movements,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
