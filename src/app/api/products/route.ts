import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const categoryId = searchParams.get('categoryId');
    const search = searchParams.get('search');

    const filters: string[] = [];
    const params: Record<string, any> = {};

    if (categoryId) {
      filters.push(`categoryId == $categoryId`);
      params.categoryId = categoryId;
    }

    if (search) {
      filters.push(`(name match $search || sku match $search || barcode match $search || brand match $search)`);
      params.search = `*${search}*`;
    }

    const filterStr = filters.join(' && ');
    const products = await SanityStore.fetchAll('product', filterStr, params);

    return NextResponse.json({ success: true, data: products });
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
      return NextResponse.json({ success: false, message: 'Product name is required' }, { status: 400 });
    }

    if (!body.sku) {
      const all = await SanityStore.fetchAll('product');
      body.sku = `SKU-${1000 + all.length + 1}`;
    }

    if (!body.barcode) {
      body.barcode = body.sku;
    }

    const newProduct = await SanityStore.create('product', {
      ...body,
      stockQuantity: body.stockQuantity ?? body.stock ?? 0,
      costPrice: body.costPrice || 0,
      sellingPrice: body.sellingPrice || 0,
      isActive: body.isActive ?? true,
    });

    return NextResponse.json({ success: true, data: newProduct });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
