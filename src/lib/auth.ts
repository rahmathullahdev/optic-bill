import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { extractBearerToken, verifyToken, type Role, type SessionUser } from '@/lib/jwt';
import { defaultRolesFor } from '@/lib/auth/policy';
import { apiKeyFor } from '@/lib/auth/api-keys';
import { API_KEY_PREFIX } from '@/lib/auth/api-scopes';

function safePathname(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return '/';
  }
}

export type { Role, SessionUser } from '@/lib/jwt';
export { ROLES, getJwtSecret, getTokenExpiry, signToken, verifyToken, extractBearerToken } from '@/lib/jwt';

export function unauthorized(message = 'Authentication required') {
  return NextResponse.json({ success: false, message }, { status: 401 });
}

export function forbidden(message = 'You do not have permission to perform this action') {
  return NextResponse.json({ success: false, message }, { status: 403 });
}

/**
 * Data Access Layer guard for Route Handlers.
 *
 * This is the *secure* check described in the Next.js authentication guide: the
 * token signature is verified AND the user is re-read from the database, so a
 * suspended or deleted account stops working immediately rather than at token
 * expiry.
 *
 * Returns the session user, or a ready-to-return 401/403 NextResponse. Callers
 * must check for a response before continuing:
 *
 *   const auth = await requireAuth(req);
 *   if (isAuthResponse(auth)) return auth;
 *
 * Note: `src/proxy.ts` performs a cheap optimistic check on every /api request
 * so unauthenticated traffic is rejected at the edge. This DAL call is the
 * authoritative check and must stay in place — proxy alone is not a defence.
 *
 * The user record is remembered for USER_CHECK_TTL_MS so that every request
 * does not wait on an extra database round trip. Any change to a user
 * (deactivate, edit, delete) calls forgetUserChecks(), so on this server it
 * still takes effect at once; another server instance may take up to the TTL.
 */
const USER_CHECK_TTL_MS = 60_000;
/** Whether each signed-in user still exists and is active, as last read from the database. */
const userChecks = new Map<string, { at: number; isActive: boolean }>();

/** Forget every remembered user check, so the next request reads the user again. Call after changing any user. */
export function forgetUserChecks(): void {
  userChecks.clear();
}

export async function requireAuth(
  req: Request,
  allowedRoles?: Role[]
): Promise<SessionUser | NextResponse> {
  const token = extractBearerToken(req);
  if (!token) return unauthorized('Authentication required');

  if (token.startsWith(API_KEY_PREFIX)) {
    const key = await apiKeyFor(token, req.method, safePathname(req.url)).catch(() => null);
    return key ? { id: `api-key:${key.id}`, email: 'api-key', role: 'ADMIN', fullName: key.name } : unauthorized('This API key is not valid here');
  }

  const session = verifyToken(token);
  if (!session) return unauthorized('Invalid or expired session');

  let user: any;
  const remembered = userChecks.get(session.id);
  if (remembered && Date.now() - remembered.at < USER_CHECK_TTL_MS) {
    user = { isActive: remembered.isActive };
  } else {
    try {
      user = await SanityStore.fetchOne('user', session.id);
    } catch {
      return unauthorized('Invalid or expired session');
    }
    // A missing account is not remembered, so it is looked up again next time.
    if (user) userChecks.set(session.id, { at: Date.now(), isActive: user.isActive !== false });
  }

  if (!user) return unauthorized('Account no longer exists');
  if (user.isActive === false) return forbidden('This account has been deactivated');

  // Explicit roles from the handler win; otherwise the central matrix in
  // lib/auth/policy.ts decides, so no route is left on "any signed-in user".
  const roles = allowedRoles ?? defaultRolesFor(req.method, safePathname(req.url));
  if (!roles.includes(session.role)) {
    return forbidden();
  }

  return session;
}

/** Narrowing helper so callers get a typed user after the response check. */
export function isAuthResponse(value: SessionUser | NextResponse): value is NextResponse {
  return value instanceof NextResponse;
}

/** Convenience wrapper for admin-only Route Handlers. */
export async function requireAdmin(req: Request): Promise<SessionUser | NextResponse> {
  return requireAuth(req, ['ADMIN']);
}