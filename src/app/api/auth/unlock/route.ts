import { NextResponse } from 'next/server';
import { checkPin, readLockPass } from '@/lib/auth/pin';
import { signToken } from '@/lib/jwt';
import { SanityStore } from '@/lib/sanity/db';
import { setSessionCookie } from '@/lib/auth/session-cookie';

/** POST { lockPass, pin }: a locked browser gets its session back. Five wrong PINs, and only the password works. */
export async function POST(req: Request) {
  const fail = (message: string, status: number, code?: string) => NextResponse.json({ success: false, message, code }, { status });
  try {
    const body = await req.json().catch(() => ({}));
    const userId = readLockPass(String(body.lockPass || ''));
    if (!userId) return fail('The lock has expired. Sign in with your password.', 403, 'PASSWORD');
    if (!/^\d{4,6}$/.test(String(body.pin || ''))) return fail('Enter your PIN', 400);
    const user = await SanityStore.fetchOne<any>('user', userId);
    if (!user || user.isActive === false) return fail('This account cannot sign in', 403, 'PASSWORD');
    const result = await checkPin(userId, String(body.pin));
    if (result === 'BLOCKED') return fail('Too many wrong PINs. Sign in with your password.', 403, 'PASSWORD');
    if (result === 'WRONG') return fail('Wrong PIN', 400);
    const token = signToken({ id: user.id, email: user.email, role: user.role, fullName: user.fullName || user.name });
    return setSessionCookie(NextResponse.json({ success: true, data: { token } }), req, token);
  } catch (error: any) {
    console.error('Unlock error:', error);
    return fail('Could not unlock', 500);
  }
}
