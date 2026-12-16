import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { SanityStore } from '@/lib/sanity/db';

const schema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(6, 'The new password needs at least 6 characters').max(72, 'The new password is too long'),
});

/** POST /api/auth/password: a signed-in user changes their own password. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });
  try {
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const user = await SanityStore.fetchOne<any>('user', String(auth.id));
    if (!user?.passwordHash) return fail('User not found', 404);
    if (!(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) return fail('The current password is wrong');
    await SanityStore.update('user', user.id, { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12) });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
