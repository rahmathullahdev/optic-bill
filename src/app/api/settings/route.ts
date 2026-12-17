import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { shopSettingsSchema } from '@/lib/settings/shop';

export async function GET(req: Request) {
  // Business identity (name/address/GSTIN/printer size) is read by the POS and
  // by the customer + product forms, so every signed-in user needs it. Only
  // changing it is admin-only.
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const all = await SanityStore.fetchAll('settings');
    const settings = all[0] || {
      businessName: 'Optics Billing System',
      address: 'Main Street, City',
      phone: '+91 98765 43210',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
    };
    return NextResponse.json({ success: true, data: settings });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const parsed = shopSettingsSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'Check the settings' }, { status: 400 });
    const body = parsed.data;
    const all = await SanityStore.fetchAll<any>('settings');
    // Decided once, together with the balances themselves, by /api/offers/loyalty.
    delete body.loyaltyBalances;
    if (body.loyalty?.redeemOn && !all[0]?.loyaltyBalances) {
      return NextResponse.json({ success: false, message: 'First choose what happens to the points customers already have' }, { status: 409 });
    }

    let updated;
    if (all.length > 0) {
      updated = await SanityStore.update('settings', all[0].id, body);
    } else {
      updated = await SanityStore.create('settings', body);
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
