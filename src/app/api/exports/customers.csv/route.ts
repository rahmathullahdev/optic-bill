import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const customers = (await SanityStore.fetchAll('customer')) || [];

    const headers = 'CustomerCode,Name,Phone,Email,City,TotalPurchases,Balance\n';
    const rows = customers.map((c: any) =>
      `"${c.customerCode || ''}","${c.name || ''}","${c.phone || ''}","${c.email || ''}","${c.city || ''}",${c.totalPurchases || 0},${c.balance || 0}`
    ).join('\n');

    const csvContent = headers + rows;

    return new Response(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="customers-export.csv"',
      },
    });
  } catch (error: any) {
    return new Response('Error generating CSV', { status: 500 });
  }
}
