import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import bcrypt from 'bcryptjs';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const users = await SanityStore.fetchAll('user');
    const safeUsers = users.map(({ passwordHash, ...u }: any) => u);
    return NextResponse.json({ success: true, data: safeUsers });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    if (!body.email || !body.password) {
      return NextResponse.json({ success: false, message: 'Email and password are required' }, { status: 400 });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(body.password, salt);

    const newUser = await SanityStore.create('user', {
      fullName: body.fullName || body.name || 'Staff User',
      email: body.email,
      passwordHash,
      role: body.role || 'STAFF',
      isActive: body.isActive ?? true,
    });

    const { passwordHash: _, ...safeUser } = newUser;
    return NextResponse.json({ success: true, data: safeUser });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
