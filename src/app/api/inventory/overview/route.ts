import { NextResponse } from 'next/server';
import { sanityClient } from '@/lib/sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import type { CategoryStockGroup, InventoryOverview } from '@/lib/inventory/overview';

/**
 * The inventory dashboard's figures, worked out here so the browser does not
 * load every product. Same rule as lib/stock.ts: out at 0 or less, low at
 * the product's minimum (5 when none is set) or less.
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const [rows, recent]: [{ categoryId?: string | number; s: number; m: number; c: number }[], { data: any[] }] = await Promise.all([
      sanityClient.fetch(
        `*[_type == "product"]{ categoryId, "s": coalesce(stockQuantity, stock, currentStock, 0), "m": coalesce(minStockAlert, 5), "c": coalesce(costPrice, 0) }`
      ),
      SanityStore.fetchPaged('product', '', {}, 'order(coalesce(_updatedAt, _createdAt) desc)', '[0...10]'),
    ]);

    const totals = { products: rows.length, units: 0, value: 0, lowStock: 0, outOfStock: 0 };
    const groups = new Map<string, CategoryStockGroup>();
    for (const r of rows) {
      const stock = Number(r.s) || 0;
      const value = stock * (Number(r.c) || 0);
      totals.units += stock;
      totals.value += value;
      if (stock <= 0) totals.outOfStock += 1;
      else if (stock <= Number(r.m)) totals.lowStock += 1;

      const key = String(r.categoryId ?? '');
      const g = groups.get(key) || { categoryId: key, productCount: 0, totalStock: 0, value: 0 };
      g.productCount += 1;
      g.totalStock += stock;
      g.value += value;
      groups.set(key, g);
    }

    const data: InventoryOverview = { totals, byCategory: [...groups.values()], recent: recent.data };
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
