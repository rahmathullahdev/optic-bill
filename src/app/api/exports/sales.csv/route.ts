import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const invoices = (await SanityStore.fetchAll('invoice')) || [];

    const headers = 'InvoiceNumber,CustomerName,CustomerPhone,TotalAmount,PaidAmount,BalanceAmount,Status,InvoiceDate\n';
    const rows = invoices.map((inv: any) =>
      `"${inv.invoiceNumber || ''}","${inv.customerName || ''}","${inv.customerPhone || ''}",${inv.totalAmount || 0},${inv.paidAmount || 0},${inv.balanceAmount || 0},"${inv.status || ''}","${inv.invoiceDate || ''}"`
    ).join('\n');

    const csvContent = headers + rows;

    return new Response(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="sales-export.csv"',
      },
    });
  } catch (error: any) {
    return new Response('Error generating CSV', { status: 500 });
  }
}
