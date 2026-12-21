import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadPin, signLockPass } from '@/lib/auth/pin';
import { clearSessionCookie } from '@/lib/auth/session-cookie';

/** POST: the browser swaps its session for a lock pass, which can only be turned back with the PIN. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    if (!(await loadPin(auth.id))?.hash) return NextResponse.json({ success: false, message: 'Set a PIN first' }, { status: 409 });
    // The session leaves the browser, the cookie included: a reload while locked renders nothing behind the lock.
    return clearSessionCookie(NextResponse.json({ success: true, data: { lockPass: signLockPass(auth.id) } }), req);
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
