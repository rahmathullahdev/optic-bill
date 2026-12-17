import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

/** GET: names for the salesperson list. Everyone who bills needs these; the full user list stays with admins. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const users = await SanityStore.fetchAll<any>('user');
    const data = users
      .map((u) => ({ id: String(u.id), fullName: u.fullName || u.name || u.email, isActive: u.isActive !== false }))
      .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)));
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
