import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { SanityStore } from '@/lib/sanity/db';
import { sanityClient } from '@/lib/sanity/client';
import { getJwtSecret, getTokenExpiry } from '@/lib/jwt';

/**
 * A short PIN that unlocks a screen the user has locked. It never signs
 * anyone in by itself: it only works with the lock pass that browser got
 * while signed in. Kept apart from the user record so no user list can return it.
 */
export const MAX_PIN_TRIES = 5;
const pinId = (userId: string) => `pin-${userId.replace(/[^A-Za-z0-9_-]/g, '_')}`;

export const loadPin = (userId: string) => SanityStore.fetchOne<{ hash: string; failures: number } | null>('loginPin', pinId(userId));

export async function savePin(userId: string, pin: string | null): Promise<void> {
  if (pin === null) {
    if (await loadPin(userId)) await SanityStore.update('loginPin', pinId(userId), { hash: null, failures: 0 });
    return;
  }
  const hash = await bcrypt.hash(pin, 12);
  await sanityClient.transaction()
    .createIfNotExists({ _id: pinId(userId), _type: 'loginPin', userId, hash, failures: 0 })
    .patch(pinId(userId), (p: any) => p.set({ hash, failures: 0 }))
    .commit();
}

/** Checks a PIN. Each try is counted before it is checked, so trying many at once gains nothing. */
export async function checkPin(userId: string, pin: string): Promise<'OK' | 'WRONG' | 'BLOCKED'> {
  const doc = await loadPin(userId);
  if (!doc?.hash) return 'BLOCKED';
  const counted = await sanityClient.patch(pinId(userId)).inc({ failures: 1 }).commit();
  if (Number(counted.failures) > MAX_PIN_TRIES) return 'BLOCKED';
  if (!(await bcrypt.compare(pin, doc.hash))) return Number(counted.failures) >= MAX_PIN_TRIES ? 'BLOCKED' : 'WRONG';
  await clearPinFailures(userId);
  return 'OK';
}

/** After a correct PIN or a full sign-in. */
export async function clearPinFailures(userId: string): Promise<void> {
  const doc = await loadPin(userId);
  if (doc?.failures) await SanityStore.update('loginPin', pinId(userId), { failures: 0 });
}

// The pass has no id or email of its own, so it can never be used as a session.
export const signLockPass = (userId: string): string => jwt.sign({ kind: 'lock', userId }, getJwtSecret(), { expiresIn: getTokenExpiry() });
export function readLockPass(pass: string): string | null {
  try {
    const decoded = jwt.verify(pass, getJwtSecret()) as jwt.JwtPayload;
    return decoded.kind === 'lock' && decoded.userId ? String(decoded.userId) : null;
  } catch {
    return null;
  }
}
