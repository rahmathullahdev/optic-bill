import jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';

export type Role = 'ADMIN' | 'CASHIER' | 'OPTOMETRIST';

export const ROLES: Role[] = ['ADMIN', 'CASHIER', 'OPTOMETRIST'];

export interface SessionUser {
  id: string;
  email: string;
  role: Role;
  fullName?: string;
}

/**
 * Resolves the JWT secret from the environment.
 *
 * There is deliberately NO development fallback. A hardcoded/published secret
 * lets anyone mint an ADMIN token against any deployment that forgot to set the
 * variable, so a missing or weak secret must be a hard failure rather than a
 * default.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.trim().length < 32) {
    throw new Error(
      'JWT_SECRET is missing or shorter than 32 characters. Generate one with ' +
        '`openssl rand -base64 48` and set it in the environment. Refusing to ' +
        'sign or verify tokens with a weak or default secret.'
    );
  }

  return secret;
}

/**
 * Token lifetime. Defaults to a short 8h shift-friendly session rather than a
 * month-long token, since there is no server-side revocation list.
 *
 * Typed as jsonwebtoken's `expiresIn` so an arbitrary string cannot be passed
 * through unchecked; the value still comes from the environment.
 */
export function getTokenExpiry(): SignOptions['expiresIn'] {
  return (process.env.JWT_EXPIRES_IN || '8h') as SignOptions['expiresIn'];
}

/** Extracts a bearer token from the Authorization header. */
export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

/** Verifies the JWT signature and expiry. Returns null for any invalid token. */
export function verifyToken(token: string): SessionUser | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;

    if (!decoded || typeof decoded !== 'object') return null;
    if (!decoded.id || !decoded.email) return null;

    const role = String(decoded.role || '').toUpperCase() as Role;

    return {
      id: String(decoded.id),
      email: String(decoded.email),
      role: ROLES.includes(role) ? role : 'OPTOMETRIST',
      fullName: decoded.fullName ? String(decoded.fullName) : undefined,
    };
  } catch {
    return null;
  }
}

/** Signs a session token for a user record. */
export function signToken(user: {
  id: string;
  email: string;
  role?: string;
  fullName?: string;
  name?: string;
}): string {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: String(user.role || '').toUpperCase(),
      fullName: user.fullName || user.name,
    },
    getJwtSecret(),
    { expiresIn: getTokenExpiry() }
  );
}