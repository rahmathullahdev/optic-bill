import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { searchParams } = new URL(req.url);
  const limit = Math.max(1, Number(searchParams.get('limit') || 100));
  const customers = await SanityStore.fetchAllCached('customer');
  const data = customers.map((c:any)=>({ id: String(c.id), fullName: c.fullName || c.name || 'Customer', phone: c.phone || '', email: c.email || null, loyaltyPoints: Number(c.loyaltyPoints || 0) })).sort((a,b)=>b.loyaltyPoints-a.loyaltyPoints).slice(0, limit);
  const held = customers.map((c:any)=>Math.max(0, Number(c.loyaltyPoints) || 0));
  return NextResponse.json({ success: true, data, meta: { points: held.reduce((s: number, n: number) => s + n, 0) } });
}
