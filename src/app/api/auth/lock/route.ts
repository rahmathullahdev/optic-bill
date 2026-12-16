import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadPin, signLockPass } from '@/lib/auth/pin';

/** POST: the browser swaps its session for a lock pass, which can only be turned back with the PIN. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    if (!(await loadPin(auth.id))?.hash) return NextResponse.json({ success: false, message: 'Set a PIN first' }, { status: 409 });
    return NextResponse.json({ success: true, data: { lockPass: signLockPass(auth.id) } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
