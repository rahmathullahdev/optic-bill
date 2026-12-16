import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { newApiKey, type ApiKey } from '@/lib/auth/api-keys';
import { API_SCOPES, type ApiScope } from '@/lib/auth/api-scopes';
import { SanityStore } from '@/lib/sanity/db';

const schema = z.object({
  name: z.string().trim().min(2, 'Say what the key is for').max(60),
  scopes: z.array(z.enum(Object.keys(API_SCOPES) as [ApiScope, ...ApiScope[]])).min(1, 'Choose what the key may read'),
});
const shown = ({ hash: _hash, ...key }: ApiKey) => key;

export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    return NextResponse.json({ success: true, data: (await SanityStore.fetchAll<ApiKey>('apiKey')).map(shown) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** POST { name, scopes }: makes a key. The answer is the only time the key itself is shown. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const { key, hash, hint } = newApiKey();
    const saved = await SanityStore.create<ApiKey>('apiKey', { ...parsed.data, hash, hint, createdBy: auth.id, createdByName: auth.fullName || auth.email });
    return NextResponse.json({ success: true, data: { ...shown(saved), key } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
