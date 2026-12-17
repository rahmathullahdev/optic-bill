import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('search') || '').trim().toLowerCase();
  const moduleFilter = searchParams.get('module');
  const resultFilter = searchParams.get('result');
  const userId = searchParams.get('userId');
  const hasPageParam = searchParams.has('page') || searchParams.has('limit');
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const limit = Math.min(500, Math.max(1, Number(searchParams.get('limit')) || 20));

  let logs = await SanityStore.fetchAll('auditLog', userId ? 'userId == $userId' : '', userId ? { userId } : {});
  if (moduleFilter && moduleFilter !== 'ALL') {
    logs = logs.filter((l: any) => String(l.module || '').toUpperCase() === moduleFilter.toUpperCase());
  }
  if (resultFilter && resultFilter !== 'ALL') {
    logs = logs.filter((l: any) => String(l.result || '').toUpperCase() === resultFilter.toUpperCase());
  }
  if (q) logs = logs.filter((l: any) => JSON.stringify(l).toLowerCase().includes(q));

  logs.sort((a: any, b: any) => String(b.timestamp || b.createdAt || '').localeCompare(String(a.timestamp || a.createdAt || '')));

  const totalRecords = logs.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
  const paged = hasPageParam ? logs.slice((page - 1) * limit, page * limit) : logs;

  return NextResponse.json({
    success: true,
    data: paged,
    meta: { totalRecords, totalPages, currentPage: page, pageSize: limit },
  });
}
