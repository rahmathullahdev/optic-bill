import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange, invoicesInRange, aggregateLines, sumBy, loadInvoices } from '@/lib/reports';
import { sameCategoryId, shortCategoryId } from '@/lib/category-id';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const range = parseRange(req.url);
    const [categories, products, invoices] = (await Promise.all([
      SanityStore.fetchAllCached('category'),
      SanityStore.fetchAllCached('product'),
      reportBranch(req).then((at) => loadInvoices(at.only)),
    ])) as [any[], any[], Awaited<ReturnType<typeof loadInvoices>>];
    const scoped = invoicesInRange(invoices, range);

    // Revenue per category is derived from real invoice lines. This route
    // previously reported 10 * sellingPrice per product and
    // productCount * 5 units, regardless of whether anything had been sold.
    const lines = aggregateLines(scoped);

    const soldByCategory = new Map<string, { units: number; revenue: number }>();
    for (const [productId, agg] of Object.entries(lines)) {
      const product = products.find((p: any) => String(p.id) === productId);
      if (!product) continue;
      const catKey = shortCategoryId(product.categoryId);
      if (!soldByCategory.has(catKey)) soldByCategory.set(catKey, { units: 0, revenue: 0 });
      const acc = soldByCategory.get(catKey)!;
      acc.units += agg.unitsSold;
      acc.revenue += agg.revenue;
    }

    const breakdown = categories.map((cat: any) => {
      const catProducts = products.filter((p: any) => sameCategoryId(p.categoryId, cat.id));
      const stock = sumBy(catProducts, (p: any) => Number(p.stockQuantity || 0));
      const inventoryValue = sumBy(
        catProducts,
        (p: any) => (Number(p.stockQuantity) || 0) * (Number(p.costPrice) || 0)
      );
      const sold = soldByCategory.get(shortCategoryId(cat.id)) || { units: 0, revenue: 0 };

      return {
        id: cat.id,
        name: cat.name,
        isActive: cat.isActive ?? true,
        productCount: catProducts.length,
        stock,
        inventoryValue,
        revenue: sold.revenue,
        unitsSold: sold.units,
      };
    });

    // Products with a missing or unknown categoryId still need somewhere to go.
    const orphans = products.filter(
      (p: any) => !categories.some((c: any) => sameCategoryId(c.id, p.categoryId))
    );
    if (orphans.length) {
      const orphanSold = orphans.reduce((acc: number, p: any) => {
        const agg = lines[String(p.id)];
        return acc + (agg?.revenue || 0);
      }, 0);
      breakdown.push({
        id: 'uncategorised',
        name: 'Uncategorised',
        isActive: true,
        productCount: orphans.length,
        stock: sumBy(orphans, (p: any) => Number(p.stockQuantity || 0)),
        inventoryValue: sumBy(
          orphans,
          (p: any) => (Number(p.stockQuantity) || 0) * (Number(p.costPrice) || 0)
        ),
        revenue: orphanSold,
        unitsSold: orphans.reduce(
          (acc: number, p: any) => acc + (lines[String(p.id)]?.unitsSold || 0),
          0
        ),
      });
    }

    const totalRevenue = sumBy(breakdown, (c) => c.revenue);
    const topCategory = breakdown.reduce(
      (best, c) => (c.revenue > best.revenue ? c : best),
      breakdown[0] || { name: '—', revenue: 0 }
    );

    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          totalCategories: categories.length,
          activeCategories: breakdown.filter((c) => c.isActive).length,
          totalRevenue,
          totalInventoryValue: sumBy(breakdown, (c) => c.inventoryValue),
          topCategory: topCategory?.name || '—',
          topCategoryRevenue: topCategory?.revenue || 0,
        },
        categoryBreakdown: breakdown,
        range: range.label,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}