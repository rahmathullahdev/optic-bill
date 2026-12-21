import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { cleanOfferBody } from '@/lib/offers/validate';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const withOrders = new URL(req.url).searchParams.get('withOrders') === '1';
    const [offers, bills] = await Promise.all([
      SanityStore.fetchAllCached<any>('offer'),
      withOrders ? SanityStore.fetchAllCached<any>('invoice', 'defined(couponCode) && status != "VOID"') : null,
    ]);
    if (bills) {
      const byCode = new Map<string, any[]>();
      for (const b of bills) byCode.set(b.couponCode, [...(byCode.get(b.couponCode) || []), { id: b.id, invoiceNumber: b.invoiceNumber, date: b.invoiceDate || b.createdAt }]);
      for (const o of offers) if (o.code) o.orders = byCode.get(o.code) || [];
    }
    return NextResponse.json({ success: true, data: offers });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const raw = await req.json();
    let body;
    try { body = cleanOfferBody(raw); } catch (e: any) { return NextResponse.json({ success: false, message: e.message }, { status: 400 }); }
    if (body.code) {
      const clash = await SanityStore.findWhere('offer', 'code == $code', { code: body.code });
      if (clash) return NextResponse.json({ success: false, message: `Code ${body.code} is already used by "${clash.name}"` }, { status: 409 });
    }
    const newOffer = await SanityStore.create('offer', { ...body, usedCount: 0 });
    return NextResponse.json({ success: true, data: newOffer });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
