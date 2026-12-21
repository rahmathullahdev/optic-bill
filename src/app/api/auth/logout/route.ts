import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth/session-cookie';

/** POST: removes the session cookie. Public, so an expired session can still sign out; it only ever clears. */
export async function POST(req: Request) {
  return clearSessionCookie(NextResponse.json({ success: true }), req);
}
