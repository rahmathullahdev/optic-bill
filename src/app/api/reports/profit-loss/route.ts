import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange } from '@/lib/reports';
import { profitLossSummary } from '@/lib/reports/ledgers';

export async function GET(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(auth)) return auth;
  try {
    return NextResponse.json({ success: true, data: await profitLossSummary(parseRange(req.url)) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
