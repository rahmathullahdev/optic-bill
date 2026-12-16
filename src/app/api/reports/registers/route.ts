import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange } from '@/lib/reports';
import { buildRegister } from '@/lib/reports/registers';
import { REGISTERS, RegisterKey } from '@/lib/reports/register-types';

/** One line-by-line report: `?type=purchases&startDate=...&endDate=...`. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const type = new URL(req.url).searchParams.get('type') || '';
    if (!Object.hasOwn(REGISTERS, type)) return NextResponse.json({ success: false, message: 'Unknown report' }, { status: 400 });
    const key = type as RegisterKey;
    if ('adminOnly' in REGISTERS[key] && auth.role !== 'ADMIN') return NextResponse.json({ success: false, message: 'Only an admin can see this report' }, { status: 403 });
    return NextResponse.json({ success: true, data: await buildRegister(key, parseRange(req.url), (await reportBranch(req)).only) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
