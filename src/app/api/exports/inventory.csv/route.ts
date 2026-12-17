import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { reportBranch } from '@/lib/branches';
import { sameCategoryId } from '@/lib/category-id';
import { stockAt } from '@/lib/inventory/places';
import { csvResponse, rupees } from '@/lib/reports/csv';

/** Stock as it is now, so there is no period to choose. */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const at = await reportBranch(req);
    const categoryId = new URL(req.url).searchParams.get('categoryId');
    const products = (await SanityStore.fetchAll<any>('product')).filter((p) => !categoryId || sameCategoryId(p.categoryId, categoryId));
    return csvResponse(
      ['SKU', 'Barcode', 'Name', 'Brand', 'CostPrice', 'SellingPrice', 'StockQuantity', 'IsActive'],
      products.map((p) => [p.sku, p.barcode, p.name, p.brand || p.attributes?.brand, rupees(p.costPrice), rupees(p.sellingPrice), stockAt(p, at), p.isActive ?? true]),
      'inventory-export.csv',
    );
  } catch {
    return new Response('Error generating CSV', { status: 500 });
  }
}
