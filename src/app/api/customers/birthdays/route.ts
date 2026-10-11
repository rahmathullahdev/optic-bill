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

    const birthdayCustomers = customers.filter((c: any) => {
      const dobStr = c.dateOfBirth || c.dob;
      if (!dobStr) return false;
      const dob = new Date(dobStr);
      return !isNaN(dob.getTime()) && dob.getMonth() + 1 === targetMonth;
    });

    return NextResponse.json({ success: true, data: birthdayCustomers });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
