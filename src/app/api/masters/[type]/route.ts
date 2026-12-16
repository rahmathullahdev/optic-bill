import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { masterType, parseDefault } from '@/lib/master-data/masters';

/** Lists the items of one master (seeding the defaults on first read). */
export async function GET(req: Request, { params }: { params: Promise<{ type: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { type } = await params;
    const config = masterType(type);
    if (!config) return NextResponse.json({ success: false, message: 'Unknown master type' }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('includeInactive') === 'true';

    let items = await SanityStore.fetchAll('masterItem', 'masterType == $type', { type });
    if (items.length === 0 && config.defaults && config.defaults.length > 0) {
      for (const [i, entry] of config.defaults.entries()) {
        const { name, value } = parseDefault(entry);
        await SanityStore.create('masterItem', { masterType: type, name, value, displayOrder: i, isActive: true, isSystem: true });
      }
      items = await SanityStore.fetchAll('masterItem', 'masterType == $type', { type });
    }
    if (!includeInactive) items = items.filter((i: any) => i.isActive !== false);
    items.sort((a: any, b: any) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || String(a.name).localeCompare(String(b.name)));

    return NextResponse.json({ success: true, data: items, master: config });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Adds an item to a master. */
export async function POST(req: Request, { params }: { params: Promise<{ type: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { type } = await params;
    const config = masterType(type);
    if (!config) return NextResponse.json({ success: false, message: 'Unknown master type' }, { status: 404 });

    const body = await req.json();
    const name = String(body.name || '').trim();
    if (!name) return NextResponse.json({ success: false, message: 'Name is required' }, { status: 400 });

    const clash = await SanityStore.findWhere('masterItem', 'masterType == $type && lower(name) == $name', { type, name: name.toLowerCase() });
    if (clash) return NextResponse.json({ success: false, message: `"${name}" already exists`, data: clash }, { status: 409 });

    const existing = await SanityStore.fetchAll('masterItem', 'masterType == $type', { type });
    const item = await SanityStore.create('masterItem', {
      masterType: type,
      name,
      value: config.hasValue && body.value !== undefined && body.value !== '' ? Number(body.value) : undefined,
      displayOrder: existing.length,
      isActive: true,
      createdBy: authGuard.id,
      createdByName: authGuard.fullName || authGuard.email,
    });
    return NextResponse.json({ success: true, data: item }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
