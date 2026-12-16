import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadLedgers } from '@/lib/accounts/vouchers';

/** Tax ledgers the shop added, for the purchase form. Without any, purchase GST goes to Input GST. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const rows = [...(await loadLedgers()).values()].filter((l) => l.own && l.type === 'DUTIES' && !l.isGroup && !l.mergedInto);
    return NextResponse.json({ success: true, data: rows.map((l) => ({ id: l.id, name: l.name })) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
