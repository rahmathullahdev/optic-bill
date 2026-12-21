import { NextResponse, type NextRequest } from 'next/server';
import { API_KEY_PREFIX, apiKeyMayRead } from '@/lib/auth/api-scopes';
import { extractBearerToken, verifyToken } from '@/lib/jwt';

/**
 * Optimistic API gate.
 *
 * Next.js 16 renamed the `middleware` convention to `proxy` (see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md).
 *
 * This runs ahead of every /api request and rejects unauthenticated traffic
 * before it reaches a Route Handler. It is an *optimistic* check only — it
 * validates the JWT signature but cannot cheaply confirm the account is still
 * active. Each Route Handler must therefore also call `requireAuth()` from
 * `@/lib/auth` (the DAL), which is the authoritative check.
 *
 * Page-level protection is intentionally NOT done here: the session token is
 * stored in localStorage, so the server has no way to authenticate a document
 * request. Until the session moves to an httpOnly cookie, page gating stays in
 * `components/auth/ProtectedRoute.tsx` and all real data protection happens
 * here, at the API boundary.
 */

/** Endpoints that must stay reachable without a session. */
const PUBLIC_API_PATHS = new Set<string>([
  '/api/auth/login',
  '/api/auth/unlock',
  '/api/auth/logout',
  '/api/health',
  '/api/license/status',
  '/api/license/hardware-id',
  '/api/license/activate',
]);

function isPublicApiPath(pathname: string): boolean {
  if (PUBLIC_API_PATHS.has(pathname)) return true;
  // Tolerate a trailing slash so /api/health/ is treated the same as /api/health.
  return PUBLIC_API_PATHS.has(pathname.replace(/\/+$/, ''));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // CORS preflight carries no credentials by design.
  if (request.method === 'OPTIONS') return NextResponse.next();

  if (isPublicApiPath(pathname)) return NextResponse.next();

  const token = extractBearerToken(request);

  if (!token) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 }
    );
  }

  // A key for other programs: read only, and only some paths. The route itself checks the key.
  if (token.startsWith(API_KEY_PREFIX)) {
    return apiKeyMayRead(request.method, pathname)
      ? NextResponse.next()
      : NextResponse.json({ success: false, message: 'API keys cannot be used here' }, { status: 403 });
  }

  try {
    if (!verifyToken(token)) {
      return NextResponse.json(
        { success: false, message: 'Invalid or expired session' },
        { status: 401 }
      );
    }
  } catch (error) {
    // A misconfigured JWT_SECRET must fail closed rather than let traffic through.
    console.error('[proxy] Token verification failed:', error);
    return NextResponse.json(
      { success: false, message: 'Server authentication is not configured correctly' },
      { status: 500 }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};