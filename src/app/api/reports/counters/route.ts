import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange } from '@/lib/reports';
import { dashboardCounters } from '@/lib/reports/counters';

/** Home page counters for today, a period (`startDate`, `endDate`) and what is waiting now. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    return NextResponse.json({ success: true, data: await dashboardCounters(parseRange(req.url), auth.role === 'ADMIN', (await reportBranch(req)).only) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
