import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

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
    const body = await req.json();
    const all = await SanityStore.fetchAll('settings');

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
