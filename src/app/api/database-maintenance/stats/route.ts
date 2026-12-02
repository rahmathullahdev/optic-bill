import { NextResponse } from 'next/server';
import { sanityClient } from '@/lib/sanity/client';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  try {
    const counts: Record<string, number> = await sanityClient.fetch(`{
      "invoice": count(*[_type == "invoice"]), "customer": count(*[_type == "customer"]), "product": count(*[_type == "product"]),
      "payment": count(*[_type == "payment"]), "labJob": count(*[_type == "labJob"]), "prescription": count(*[_type == "prescription"]),
      "vendor": count(*[_type == "vendor"]), "purchase": count(*[_type == "purchase"])
    }`);
    const stats = Object.entries(counts).map(([tableName, liveRows]) => ({ tableName, sequentialScans: 0, indexScans: 0, liveRows, deadRows: 0, lastVacuum: null, lastAutoVacuum: null, lastAnalyze: new Date().toISOString(), lastAutoAnalyze: null, totalSizeBytes: '0' }));
    return NextResponse.json({ success: true, data: stats });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}
