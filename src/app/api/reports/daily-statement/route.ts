import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange } from '@/lib/reports';
import { statementSummary } from '@/lib/reports/statement';

/** GET /api/reports/daily-statement?startDate&endDate&method (or ?date=). */
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  try {
    const method = (new URL(req.url).searchParams.get('method') || 'all').toUpperCase();
    return NextResponse.json({ success: true, data: await statementSummary(parseRange(req.url), method, (await reportBranch(req)).only) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
