import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const categories = await SanityStore.fetchAll('category');
    const products = await SanityStore.fetchAll('product');

    const categoriesWithCount = categories.map((cat: any) => {
      const count = products.filter((p: any) => String(p.categoryId) === String(cat.id)).length;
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

    const newCategory = await SanityStore.create('category', {
      ...body,
      isActive: body.isActive ?? true,
    });

    return NextResponse.json({ success: true, data: newCategory });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
