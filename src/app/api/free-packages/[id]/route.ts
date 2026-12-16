import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { freePackageSchema } from '@/lib/products/free-packages';

type Context = { params: Promise<{ id: string }> };
const missing = () => NextResponse.json({ success: false, message: 'Package not found' }, { status: 404 });

export async function PUT(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const before = await SanityStore.fetchOne<any>('freePackage', (await params).id);
    if (!before || before.deletedAt) return missing();
    const parsed = freePackageSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const same = await SanityStore.findWhere('freePackage', '!defined(deletedAt) && lower(name) == $name && _id != $id', { name: parsed.data.name.toLowerCase(), id: before.id });
    if (same) return NextResponse.json({ success: false, message: `There is already a package called ${parsed.data.name}` }, { status: 409 });
    return NextResponse.json({ success: true, data: await SanityStore.update('freePackage', before.id, parsed.data) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const before = await SanityStore.fetchOne<any>('freePackage', (await params).id);
    if (!before || before.deletedAt) return missing();
    await SanityStore.update('freePackage', before.id, { deletedAt: new Date().toISOString(), deletedBy: auth.id });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
