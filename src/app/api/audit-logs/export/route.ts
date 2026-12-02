import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const logs = await SanityStore.fetchAll('auditLog');
  const header = 'id,action,entity,entityId,userId,createdAt\n';
  const csv = logs.map((l:any) => [l.id, l.action, l.entity, l.entityId, l.userId, l.createdAt].map(v => `"${String(v ?? '').replace(/"/g,'""')}"`).join(',')).join('\n');
  return new NextResponse(header + csv, { headers: { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="audit-logs.csv"' } });
}
