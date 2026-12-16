import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadPin, savePin } from '@/lib/auth/pin';
import { SanityStore } from '@/lib/sanity/db';

const schema = z.object({
  password: z.string().min(1, 'Enter your password'),
  /** Null takes the PIN away. */
  pin: z.string().regex(/^\d{4,6}$/, 'A PIN is 4 to 6 digits').nullable(),
});

/** GET: has the signed-in user set a PIN? */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    return NextResponse.json({ success: true, data: { hasPin: Boolean((await loadPin(auth.id))?.hash) } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** POST { password, pin }: sets, changes or removes the user's own PIN. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });
  try {
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const { password, pin } = parsed.data;
    if (pin && (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin))) return fail('Choose a PIN that is harder to guess');
    const user = await SanityStore.fetchOne<any>('user', auth.id);
    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) return fail('The password is wrong');
    await savePin(auth.id, pin);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
