import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const { searchParams } = new URL(req.url);
  const limit = Math.max(1, Number(searchParams.get('limit') || 50));
  const customers = await SanityStore.fetchAllCached('customer');
  const counts = new Map<string, number>();
  customers.forEach((c:any) => { if (c.referredBy) counts.set(String(c.referredBy), (counts.get(String(c.referredBy)) || 0) + 1); });
  const data = customers.map((c:any)=>({ id: String(c.id), fullName: c.fullName || c.name || 'Customer', phone: c.phone || '', email: c.email || null, createdAt: c.createdAt, loyaltyPoints: Number(c.loyaltyPoints || 0), referralCount: counts.get(String(c.id)) || 0 })).filter((c:any)=>c.referralCount>0).sort((a:any,b:any)=>b.referralCount-a.referralCount).slice(0, limit);
  return NextResponse.json({ success: true, data });
}
