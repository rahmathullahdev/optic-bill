import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { categoryIdForms } from '@/lib/category-id';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const category = await SanityStore.fetchOne('category', id);
    if (!category) {
      return NextResponse.json({ success: false, message: 'Category not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: category });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    const existing: any = await SanityStore.fetchOne('category', id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Category not found' }, { status: 404 });
    }

    // The system flag is owned by the seed, never by the client
    const { isSystem: _ignored, ...patch } = body;

    // Built-in categories keep their name: the product form maps the category
    // name to productType, and the master data is keyed on these categories.
    if (existing.isSystem === true && typeof patch.name === 'string' && patch.name.trim() !== String(existing.name).trim()) {
      return NextResponse.json(
        { success: false, message: `"${existing.name}" is a built-in category and cannot be renamed.` },
        { status: 409 }
      );
    }

    const updated = await SanityStore.update('category', id, patch);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;

    const existing: any = await SanityStore.fetchOne('category', id);
    if (!existing) {
      return NextResponse.json({ success: false, message: 'Category not found' }, { status: 404 });
    }

    // Built-in categories (Frame, Lens, …) are permanent base data
    if (existing.isSystem === true) {
      return NextResponse.json(
        { success: false, message: `"${existing.name}" is a built-in category and cannot be deleted.` },
        { status: 409 }
      );
    }

    // Safety guard: prevent deleting categories that have products assigned
    const { short, long } = categoryIdForms(existing.id ?? id);
    const products = await SanityStore.fetchAll('product', `categoryId in [$short, $long]`, { short, long });
    if (products.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Cannot delete category. It is referenced by ${products.length} product(s).`,
        },
        { status: 409 }
      );
    }

    await SanityStore.delete(id);
    return NextResponse.json({ success: true, message: 'Category deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
