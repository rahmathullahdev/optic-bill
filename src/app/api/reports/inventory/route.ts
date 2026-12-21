import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { stockAt, stockOf } from '@/lib/inventory/stock';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { sameCategoryId } from '@/lib/category-id';
import {
  parseRange,
  invoicesInRange,
  loadInvoices,
  sumBy,
  MS_PER_DAY,
  dayKey,
} from '@/lib/reports';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const range = parseRange(req.url);
    const url = new URL(req.url);
    const categoryFilter = url.searchParams.get('categoryId');
    const stockStatus = url.searchParams.get('stockStatus');

    // Independent reads, run together rather than one after another.
    const [at, products, categories, allMovements] = (await Promise.all([
      reportBranch(req),
      SanityStore.fetchAllCached('product'),
      SanityStore.fetchAllCached('category'),
      SanityStore.fetchAllCached('inventoryMovement'),
    ])) as [Awaited<ReturnType<typeof reportBranch>>, any[], any[], any[]];
    const stockHere = (p: any) => (at.branch ? stockAt(p, at) : stockOf(p));

    const productById = new Map(products.map((p: any) => [String(p.id), p]));

    // Movements come from the actual inventoryMovement ledger rather than the
    // hardcoded { stockIn: 50, stockOut: 20, adjustments: 5 } this route
    // returned before.
    const movements = allMovements.filter(at.only);
    const inRange = movements.filter((m: any) => {
      const raw = m.movementDate || m.createdAt || m._createdAt;
      if (!raw) return false;
      const d = new Date(raw);
      return !Number.isNaN(d.getTime()) && d >= range.start && d <= range.end;
    });

    let stockIn = 0;
    let stockOut = 0;
    let adjustments = 0;

    for (const m of inRange) {
      const qty = Number(m.quantity) || 0;
      const type = String(m.movementType || '').toUpperCase();
      if (type === 'SALE' || type.includes('OUT') || type === 'ADJUSTMENT_SUBTRACT') stockOut += qty;
      else if (type.includes('IN') || type === 'ADJUSTMENT_ADD' || type === 'RETURN') stockIn += qty;
      if (type.startsWith('ADJUSTMENT')) adjustments += qty;
    }

    // Sales reduce stock too; count them so stockOut reflects real outflow.
    const invoices = await loadInvoices(at.only);
    const salesUnits = sumBy(
      invoicesInRange(invoices, range).flatMap((inv: any) => inv.items || []),
      (item: any) => Number(item.quantity) || 0
    );

    const scoped = categoryFilter && categoryFilter !== 'all'
      ? products.filter((p: any) => sameCategoryId(p.categoryId, categoryFilter))
      : products;

    const scopedStock = scoped.map((p: any) => ({
      product: p,
      stock: stockHere(p),
      threshold: Number(p.minStockAlert ?? 5),
    }));

    const normalizedStatus = stockStatus ? stockStatus.toLowerCase() : '';
    const filtered = normalizedStatus && normalizedStatus !== 'all'
      ? scopedStock.filter((row) => {
          if (normalizedStatus === 'out' || normalizedStatus === 'out_of_stock') return row.stock <= 0;
          if (normalizedStatus === 'low' || normalizedStatus === 'low_stock') return row.stock > 0 && row.stock <= row.threshold;
          if (normalizedStatus === 'in' || normalizedStatus === 'in_stock') return row.stock > row.threshold;
          return true;
        })
      : scopedStock;

    let totalStock = 0;
    let lowStockItems = 0;
    let outOfStockItems = 0;
    let inventoryValue = 0;

    for (const row of filtered) {
      totalStock += row.stock;
      inventoryValue += row.stock * (Number(row.product.costPrice) || 0);
      if (row.stock <= 0) outOfStockItems += 1;
      else if (row.stock <= row.threshold) lowStockItems += 1;
    }

    const categoryBreakdown = categories
      .map((cat: any) => {
        const catProducts = products.filter((p: any) => sameCategoryId(p.categoryId, cat.id));
        const stock = sumBy(catProducts, (p: any) => stockHere(p));
        return {
          category: cat.name,
          categoryId: cat.id,
          stock,
          value: sumBy(
            catProducts,
            (p: any) => stockHere(p) * (Number(p.costPrice) || 0)
          ),
          productCount: catProducts.length,
        };
      })
      .sort((a: any, b: any) => b.value - a.value);

    return NextResponse.json({
      success: true,
      data: {
        kpis: {
          totalProducts: filtered.length,
          totalStock,
          lowStockItems,
          outOfStockItems,
          inventoryValue,
        },
        categoryBreakdown,
        movements: {
          stockIn,
          stockOut,
          salesUnits,
          adjustments,
          movementCount: inRange.length,
        },
        range: range.label,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}