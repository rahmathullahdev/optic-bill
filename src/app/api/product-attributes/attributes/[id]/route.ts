import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;

    const existing: any = await SanityStore.fetchOne('productAttribute', id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Attribute definition not found' }, { status: 404 });
    }

    // Seeded master attributes (Frame Color, Lens Coating, …) are permanent
    // base data, like the demo system: values can be added or removed, the
    // attribute itself cannot be deleted.
    if (existing.isSystem === true) {
      return NextResponse.json(
        { success: false, message: `"${existing.label}" is a built-in attribute and cannot be deleted. You can still edit its values.` },
        { status: 409 }
      );
    }

    await SanityStore.delete(existing.id ?? id);
    return NextResponse.json({ success: true, message: 'Attribute deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
