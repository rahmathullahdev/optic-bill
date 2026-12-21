import { NextResponse } from 'next/server';
import { extractBearerToken, verifyToken } from '@/lib/jwt';
import { setSessionCookie } from '@/lib/auth/session-cookie';

/**
 * POST: copies the session token from the Authorization header into the session cookie.
 *
 * For a browser that signed in before pages were rendered on the server: it has the token in localStorage but no
 * cookie yet. The AuthProvider calls this once per tab, so nobody has to sign in again. Only a valid token is copied.
 */
export async function POST(req: Request) {
  const token = extractBearerToken(req);
  if (!token || !verifyToken(token)) {
    return NextResponse.json({ success: false, message: 'Invalid or expired session' }, { status: 401 });
  }
  return setSessionCookie(NextResponse.json({ success: true }), req, token);
}
