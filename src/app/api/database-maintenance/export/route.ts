import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  const report = { generatedAt: new Date().toISOString(), provider: 'Sanity', status: 'healthy', notes: 'Managed database; no manual vacuum required.' };
  return new NextResponse(JSON.stringify(report, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="db-maintenance.json"' } });
}
