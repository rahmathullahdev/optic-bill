import jwt from 'jsonwebtoken';
import type { NextResponse } from 'next/server';

/**
 * The session token, kept in an httpOnly cookie as well as in the browser's localStorage.
 *
 * The cookie exists so the server can render a page with its data already in it. It is NOT accepted by the API:
 * /api routes still require the token in the Authorization header (lib/jwt extractBearerToken), so another site
 * cannot make a signed-in browser call the API (no CSRF). Server pages read the cookie and call the route code
 * directly with that header (lib/server/api.ts).
 */
export const SESSION_COOKIE = 'ob_session';
/** The branch picked in the header bar, so the server renders that branch's figures. Written by BranchContext. */
export const BRANCH_COOKIE = 'ob_branch';
/** The branch a report is limited to ("Figures for" on reports and the dashboard), for the browser session. */
export const REPORT_BRANCH_COOKIE = 'ob_report_branch';

function isHttps(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  try {
    return new URL(req.url).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Seconds until the token expires, from its own exp claim; 0 when it has none or has expired. */
function secondsLeft(token: string): number {
  const decoded = jwt.decode(token);
  const exp = decoded && typeof decoded === 'object' ? Number(decoded.exp) : 0;
  return Math.max(0, Math.floor(exp - Date.now() / 1000));
}

/** Puts the token in the session cookie, for as long as the token itself is valid. */
export function setSessionCookie(res: NextResponse, req: Request, token: string): NextResponse {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    // Lax: sent when the person follows a link to the app, never with another site's form posts or fetches.
    sameSite: 'lax',
    // Secure over https only: the desktop app serves the pages over plain http on 127.0.0.1.
    secure: isHttps(req),
    path: '/',
    maxAge: secondsLeft(token),
  });
  return res;
}

/** Removes the session cookie (sign-out, screen lock). */
export function clearSessionCookie(res: NextResponse, req: Request): NextResponse {
  res.cookies.set(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: isHttps(req), path: '/', maxAge: 0 });
  return res;
}
