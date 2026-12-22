import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { productTypeForCategory, PRODUCT_TYPES } from '@/lib/products/product-type';
import { sameCategoryId } from '@/lib/category-id';
import type { Patch } from '@sanity/client';

/** The type a saved product counts as: by its category's name (as the product list files it), else as saved on it. */
function typeOf(product: any, categories: any[]): string {
  const category = categories.find((c) => sameCategoryId(c.id || c._id, product.categoryId));
  return category ? productTypeForCategory(category.name) : String(product.productType || 'OTHER').toUpperCase();
}

async function activeProducts() {
  const [products, categories] = await Promise.all([SanityStore.fetchAllCached<any>('product'), SanityStore.fetchAllCached<any>('category')]);
  return { products: products.filter((p) => p.isActive !== false), categories };
}

/** How many saved products of each type carry each GST rate: Settings → GST and HSN shows it beside the defaults. */
export async function GET(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(auth)) return auth;
  try {
    const { products, categories } = await activeProducts();
    const data: Record<string, { total: number; rates: Record<string, number> }> = {};
    for (const t of PRODUCT_TYPES) data[t.value] = { total: 0, rates: {} };
    for (const p of products) {
      const type = typeOf(p, categories);
      const bucket = data[type] || (data[type] = { total: 0, rates: {} });
      const rate = String(Number(p.gstPercent) || 0);
      bucket.total += 1;
      bucket.rates[rate] = (bucket.rates[rate] || 0) + 1;
    }
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

const applySchema = z.object({
  productType: z.string().trim().min(1),
  gstPercent: z.number().min(0).max(100),
});

/** Sets one GST rate on every saved product of a type (Bug 29): one write, bills already made keep their rate. */
export async function POST(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = applySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ success: false, message: 'A product type and a GST rate are required' }, { status: 400 });
    const { productType, gstPercent } = parsed.data;
    const { products, categories } = await activeProducts();
    const now = new Date().toISOString();
    const due = products.filter((p) => typeOf(p, categories) === productType.toUpperCase() && (Number(p.gstPercent) || 0) !== gstPercent);
    // Sanity takes a transaction of any size, but a few hundred patches at a time keeps each request small.
    for (let i = 0; i < due.length; i += 200) {
      let tx = SanityStore.transaction();
      for (const p of due.slice(i, i + 200)) tx = tx.patch(String(p.id || p._id), (patch: Patch) => patch.set({ gstPercent, updatedAt: now }));
      await tx.commit();
    }
    return NextResponse.json({ success: true, data: { updated: due.length } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
