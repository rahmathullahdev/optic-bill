import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { runDailyMessages } from '@/lib/messages/send';
import { runBirthdayOffers, birthdayChannels } from '@/lib/offers/birthday';

/**
 * Daily run: birthday coupons, then the wishes and the owner's figures (lib/messages).
 *   GET  – called by Vercel cron (vercel.json) with the CRON_SECRET bearer token.
 *   POST – called by the app: on the first visit of the day (throttled to one
 *          run per 6 h across all browsers) or from the "Run now" button on
 *          Offers & Coupons (admin, forced).
 */
async function cronAuthorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get('authorization') === `Bearer ${secret}`;
}

export async function GET(req: Request) {
  if (!(await cronAuthorised(req))) {
    const guard = await requireAuth(req, ['ADMIN']);
    if (isAuthResponse(guard)) return guard;
  }
  try {
    const result = await runBirthdayOffers({ force: true });
    await runDailyMessages();
    return NextResponse.json({ success: true, data: { ...result, channels: birthdayChannels() } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const guard = await requireAuth(req);
  if (isAuthResponse(guard)) return guard;
  try {
    const url = new URL(req.url);
    const force = url.searchParams.get('force') === '1' && guard.role === 'ADMIN';
    const result = await runBirthdayOffers({ force });
    // The wishes and the owner's figures scan customers and the day's bills: only when the run was due.
    if (result.due) await runDailyMessages();
    return NextResponse.json({ success: true, data: { ...result, channels: birthdayChannels() } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
