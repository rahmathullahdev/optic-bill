import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;

    // Check if option is embedded inside an attribute's options array
    const allAttrs = await SanityStore.fetchAll('productAttribute');
    let foundEmbedded = false;

    for (const attr of allAttrs) {
      if (Array.isArray(attr.options) && attr.options.some((o: any) => String(o.id) === String(id))) {
        const filtered = attr.options.filter((o: any) => String(o.id) !== String(id));
        await SanityStore.update('productAttribute', attr.id, { options: filtered });
        foundEmbedded = true;
        break;
      }
    }

    if (!foundEmbedded) {
      // Otherwise attempt direct document deletion
      try {
        await SanityStore.delete(id);
      } catch (err: any) {
        console.warn('Direct option delete fallback:', err.message);
      }
    }

    return NextResponse.json({ success: true, message: 'Attribute option deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
