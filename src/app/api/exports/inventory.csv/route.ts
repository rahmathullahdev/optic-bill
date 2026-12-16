import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { reportBranch } from '@/lib/branches';
import { stockAt } from '@/lib/inventory/places';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const at = await reportBranch(req);
    const products = (await SanityStore.fetchAll('product')) || [];

    const headers = 'SKU,Barcode,Name,Brand,CostPrice,SellingPrice,StockQuantity,IsActive\n';
    const rows = products.map((p: any) =>
      `"${p.sku || ''}","${p.barcode || ''}","${p.name || ''}","${p.brand || ''}",${p.costPrice || 0},${p.sellingPrice || 0},${stockAt(p, at)},${p.isActive ?? true}`
    ).join('\n');

    const csvContent = headers + rows;

    return new Response(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="inventory-export.csv"',
      },
    });
  } catch (error: any) {
    return new Response('Error generating CSV', { status: 500 });
  }
}
