import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { sameCategoryId } from '@/lib/category-id';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const categories = await SanityStore.fetchAllCached('category');
    const products = await SanityStore.fetchAllCached('product');

    const categoriesWithCount = categories.map((cat: any) => {
      // products may store "1" or "category.1" — count both as this category
      const count = products.filter((p: any) => sameCategoryId(p.categoryId, cat.id)).length;
      return {
        ...cat,
        productCount: count,
      };
    });

    return NextResponse.json({ success: true, data: categoriesWithCount });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    if (!body.name) {
      return NextResponse.json({ success: false, message: 'Category name is required' }, { status: 400 });
    }

    // Only the seed may create system (built-in) categories
    const { isSystem: _ignored, ...rest } = body;
    const newCategory = await SanityStore.create('category', {
      ...rest,
      isActive: body.isActive ?? true,
      isSystem: false,
    });

    return NextResponse.json({ success: true, data: newCategory });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
