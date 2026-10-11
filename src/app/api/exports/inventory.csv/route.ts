import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const products = (await SanityStore.fetchAll('product')) || [];

    const headers = 'SKU,Barcode,Name,Brand,CostPrice,SellingPrice,StockQuantity,IsActive\n';
    const rows = products.map((p: any) =>
      `"${p.sku || ''}","${p.barcode || ''}","${p.name || ''}","${p.brand || ''}",${p.costPrice || 0},${p.sellingPrice || 0},${p.stockQuantity ?? p.stock ?? 0},${p.isActive ?? true}`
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
