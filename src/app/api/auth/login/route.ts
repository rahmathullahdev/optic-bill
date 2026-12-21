import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { SanityStore } from '@/lib/sanity/db';
import { signToken } from '@/lib/jwt';
import { recordLogin } from '@/lib/audit';
import { clearPinFailures } from '@/lib/auth/pin';
import { setSessionCookie } from '@/lib/auth/session-cookie';

/**
 * In-memory login throttling.
 *
 * This protects a single Node process. Behind multiple instances or a serverless
 * platform each instance keeps its own counters, so treat this as a meaningful
 * speed bump rather than a complete brute-force defence.
 */
const attempts = new Map<string, { count: number; firstAt: number; blockedUntil: number }>();

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const BLOCK_MS = 15 * 60 * 1000;

function clientKey(req: Request, email: string): string {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  return `${ip}|${email.toLowerCase()}`;
}

function isBlocked(key: string): boolean {
  const entry = attempts.get(key);
  if (!entry) return false;
  if (Date.now() < entry.blockedUntil) return true;

  // Block window elapsed — start a fresh window if it is stale.
  if (Date.now() - entry.firstAt > WINDOW_MS) attempts.delete(key);
  return false;
}

function recordFailure(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);

  if (!entry || now - entry.firstAt > WINDOW_MS) {
    attempts.set(key, { count: 1, firstAt: now, blockedUntil: 0 });
    return;
  }

  entry.count += 1;
  if (entry.count >= MAX_ATTEMPTS) entry.blockedUntil = now + BLOCK_MS;
}

function clearFailures(key: string) {
  attempts.delete(key);
}

/**
 * Creates the first ADMIN account on a completely empty install.
 *
 * Credentials come from the environment only. There is no built-in default and
 * no password comparison that bypasses bcrypt — a hardcoded `admin` account
 * would otherwise survive any password rotation and hand out full DB access.
 */
async function bootstrapAdminIfEmpty() {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL;
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!email || !password) return;

  const users = await SanityStore.fetchAll('user');
  if (users.length > 0) return;

  const passwordHash = await bcrypt.hash(password, 12);

  await SanityStore.create('user', {
    fullName: 'System Administrator',
    email: email.toLowerCase(),
    passwordHash,
    role: 'ADMIN',
    isActive: true,
  });

  console.log(`[auth] Bootstrapped initial ADMIN account for ${email.toLowerCase()}`);
}

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return NextResponse.json(
        { success: false, message: 'Email and password are required' },
        { status: 400 }
      );
    }

    const key = clientKey(req, email);

    if (isBlocked(key)) {
      return NextResponse.json(
        { success: false, message: 'Too many failed attempts. Try again in 15 minutes.' },
        { status: 429 }
      );
    }

    await bootstrapAdminIfEmpty();

    const allUsers = await SanityStore.fetchAll('user');
    const user: any = allUsers.find((u: any) => u.email?.toLowerCase() === email.toLowerCase());

    // Run a real bcrypt comparison even when the user does not exist so that
    // response timing does not reveal which emails are registered.
    const passwordHash = user?.passwordHash || DUMMY_HASH;
    const isMatch = await bcrypt.compare(password, passwordHash);

    if (!user || !isMatch) {
      recordFailure(key);
      // Only known accounts are logged, so guessing addresses cannot fill the log.
      if (user) await recordLogin(req, user.email, user, 'FAILURE', 'Wrong password');
      return NextResponse.json({ success: false, message: 'Invalid credentials' }, { status: 401 });
    }

    if (user.isActive === false) {
      recordFailure(key);
      await recordLogin(req, user.email, user, 'FAILURE', 'Account deactivated');
      return NextResponse.json(
        { success: false, message: 'This account has been deactivated' },
        { status: 403 }
      );
    }

    clearFailures(key);
    await clearPinFailures(String(user.id)).catch(() => {});
    await recordLogin(req, user.email, user, 'SUCCESS');

    try {
      await SanityStore.update('user', user.id, { lastLogin: new Date().toISOString() });
    } catch (updateErr) {
      console.warn('Failed to update lastLogin for user:', updateErr);
    }

    const token = signToken({
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName || user.name,
    });

    const { passwordHash: _discarded, ...userWithoutPass } = user;
    const safeUser = {
      ...userWithoutPass,
      name: user.fullName || user.name || 'User',
      role: String(user.role || '').toUpperCase(),
    };

    return setSessionCookie(NextResponse.json({ success: true, data: { token, user: safeUser } }), req, token);
  } catch (error: any) {
    console.error('Login error:', error);
    return NextResponse.json(
      { success: false, message: 'Login failed' },
      { status: 500 }
    );
  }
}

/**
 * A valid bcrypt hash of a value nobody knows, used to keep the failure path's
 * timing comparable to the success path.
 */
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.7Xr5DdF7BxQ0eCPXVU5Z7Hqz0YqTfOq';