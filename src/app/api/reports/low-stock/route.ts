import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { stockAt, stockOf } from '@/lib/inventory/stock';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { shortCategoryId } from '@/lib/category-id';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const [at, products, categories] = (await Promise.all([
      reportBranch(req),
      SanityStore.fetchAllCached('product'),
      SanityStore.fetchAllCached('category'),
    ])) as [Awaited<ReturnType<typeof reportBranch>>, any[], any[]];
    const categoryName = new Map(categories.map((c: any) => [shortCategoryId(c.id), c.name]));

    const rows = products
      .map((p: any) => {
        const stock = at.branch ? stockAt(p, at) : stockOf(p);
        const threshold = Number(p.minStockAlert ?? 5);
        return {
          ...p,
          stock,
          minStockAlert: threshold,
          categoryName: categoryName.get(shortCategoryId(p.categoryId)) || 'Uncategorised',
          // Surfaced so the table can highlight the more urgent rows.
          stockStatus: stock <= 0 ? 'OUT' : stock <= threshold ? 'LOW' : 'OK',
          shortfall: stock >= threshold ? 0 : threshold - stock,
          stockValue: stock * (Number(p.costPrice) || 0),
        };
      })
      // Out-of-stock is more urgent than merely low, so order it first.
      .filter((p: any) => p.stockStatus !== 'OK')
      .sort((a: any, b: any) => {
        const rank = { OUT: 0, LOW: 1 } as Record<string, number>;
        return (rank[a.stockStatus] ?? 2) - (rank[b.stockStatus] ?? 2) || b.shortfall - a.shortfall;
      });

    return NextResponse.json({
      success: true,
      data: rows,
      meta: {
        totalProducts: products.length,
        outOfStock: rows.filter((r: any) => r.stockStatus === 'OUT').length,
        lowStock: rows.filter((r: any) => r.stockStatus === 'LOW').length,
        atRiskValue: rows.reduce((sum: number, r: any) => sum + r.stockValue, 0),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
