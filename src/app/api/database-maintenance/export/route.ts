import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { countRecords } from '@/lib/records';

export async function GET(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  try {
    const report = { generatedAt: new Date().toISOString(), records: await countRecords() };
    return new NextResponse(JSON.stringify(report, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="record-counts.json"' } });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}
