import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextBarcode } from '@/lib/products/barcode';

/** Allocates the next store barcode (6 digits) for the product form's Auto-Gen button. */
export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;
  try {
    const barcode = await nextBarcode();
    return NextResponse.json({ success: true, data: { barcode } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
