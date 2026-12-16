import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { masterType } from '@/lib/master-data/masters';

async function loadItem(type: string, id: string) {
  const item: any = await SanityStore.fetchOne('masterItem', id);
  return item && item.masterType === type ? item : null;
}

/** Renames an item, changes its value or active flag. */
export async function PUT(req: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { type, id } = await params;
    const config = masterType(type);
    if (!config) return NextResponse.json({ success: false, message: 'Unknown master type' }, { status: 404 });
    const item = await loadItem(type, id);
    if (!item) return NextResponse.json({ success: false, message: 'Item not found' }, { status: 404 });

    const body = await req.json();
    const patch: Record<string, any> = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) return NextResponse.json({ success: false, message: 'Name is required' }, { status: 400 });
      const clash = await SanityStore.findWhere('masterItem', 'masterType == $type && lower(name) == $name && _id != $id', { type, name: name.toLowerCase(), id: item.id });
      if (clash) return NextResponse.json({ success: false, message: `"${name}" already exists` }, { status: 409 });
      patch.name = name;
    }
    if (config.hasValue && body.value !== undefined) patch.value = body.value === '' || body.value === null ? undefined : Number(body.value);
    if (body.isActive !== undefined) patch.isActive = !!body.isActive;
    if (body.displayOrder !== undefined) patch.displayOrder = Number(body.displayOrder) || 0;

    patch.updatedByName = authGuard.fullName || authGuard.email;

    const updated = await SanityStore.update('masterItem', item.id, patch);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Removes an item. Seeded items are deactivated instead so references stay readable. */
export async function DELETE(req: Request, { params }: { params: Promise<{ type: string; id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { type, id } = await params;
    const item = await loadItem(type, id);
    if (!item) return NextResponse.json({ success: false, message: 'Item not found' }, { status: 404 });
    if (item.isSystem) {
      await SanityStore.update('masterItem', item.id, { isActive: false });
      return NextResponse.json({ success: true, deactivated: true });
    }
    await SanityStore.delete(item.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
