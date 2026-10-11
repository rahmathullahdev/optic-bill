import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const monthParam = searchParams.get('month');
    const targetMonth = monthParam ? parseInt(monthParam, 10) : new Date().getMonth() + 1;

    const customers = (await SanityStore.fetchAll('customer')) || [];

    const anniversaryCustomers = customers.filter((c: any) => {
      const annivStr = c.anniversaryDate || c.anniversary;
      if (!annivStr) return false;
      const anniv = new Date(annivStr);
      return !isNaN(anniv.getTime()) && anniv.getMonth() + 1 === targetMonth;
    });

    return NextResponse.json({ success: true, data: anniversaryCustomers });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
