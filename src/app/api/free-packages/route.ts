import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { freePackageSchema, type FreePackage } from '@/lib/products/free-packages';

/** GET /api/free-packages?active=1: packages given free with a bill, by name. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const active = new URL(req.url).searchParams.get('active') === '1';
    const rows = await SanityStore.fetchAll<FreePackage>('freePackage', `!defined(deletedAt)${active ? ' && isActive != false' : ''}`);
    return NextResponse.json({ success: true, data: rows.sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = freePackageSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const same = await SanityStore.findWhere('freePackage', '!defined(deletedAt) && lower(name) == $name', { name: parsed.data.name.toLowerCase() });
    if (same) return NextResponse.json({ success: false, message: `There is already a package called ${parsed.data.name}` }, { status: 409 });
    return NextResponse.json({ success: true, data: await SanityStore.create('freePackage', { ...parsed.data, createdBy: auth.id }) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
