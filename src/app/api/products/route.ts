import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { categoryIdForms } from '@/lib/category-id';
import { nextBarcode, productWithBarcode } from '@/lib/products/barcode';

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
      // products may store "1" or "category.1" — match both
      const { short, long } = categoryIdForms(categoryId);
      filters.push(`categoryId in [$catShort, $catLong]`);
      params.catShort = short;
      params.catLong = long;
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
      body.sku = await nextDocumentNumber('product-sku', 'SKU', 1000);
    }

    // Barcodes are 6-digit store numbers unless the product carries a real one.
    body.barcode = String(body.barcode || '').trim();
    if (body.barcode) {
      const clash = await productWithBarcode(body.barcode);
      if (clash) return NextResponse.json({ success: false, message: `Barcode ${body.barcode} is already used by "${clash.name}"` }, { status: 409 });
    } else {
      body.barcode = await nextBarcode();
    }

    const initialStock = Number(body.initialStock ?? body.stockQuantity ?? body.stock ?? 0) || 0;
    const newProduct = await SanityStore.create('product', {
      ...body,
      stockQuantity: initialStock,
      stock: initialStock,
      costPrice: Number(body.costPrice) || 0,
      sellingPrice: Number(body.sellingPrice) || 0,
      mrp: body.mrp ?? body.sellingPrice ?? 0,
      gstPercent: Number(body.gstPercent) || 0,
      minStockAlert: Number(body.minStockAlert ?? 5),
      isActive: body.isActive ?? true,
    });

    return NextResponse.json({ success: true, data: newProduct });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
