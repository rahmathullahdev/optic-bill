import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import bcrypt from 'bcryptjs';
import { requireAuth, isAuthResponse, forgetUserChecks } from '@/lib/auth';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const user = await SanityStore.fetchOne('user', id);
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }
    const { passwordHash, ...safeUser } = user;
    return NextResponse.json({ success: true, data: safeUser });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    const patchData: Record<string, any> = { ...body };
    if (body.password) {
      const salt = await bcrypt.genSalt(10);
      patchData.passwordHash = await bcrypt.hash(body.password, salt);
      delete patchData.password;
    }

    const updated = await SanityStore.update('user', id, patchData);
    forgetUserChecks();
    const { passwordHash, ...safeUser } = updated;
    return NextResponse.json({ success: true, data: safeUser });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    await SanityStore.delete(id);
    forgetUserChecks();
    return NextResponse.json({ success: true, message: 'User deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
