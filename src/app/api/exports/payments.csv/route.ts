import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { reportBranch } from '@/lib/branches';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const payments = ((await SanityStore.fetchAll<any>('payment')) || []).filter((await reportBranch(req)).only);

    const headers = 'PaymentNumber,InvoiceId,Amount,PaymentMethod,PaymentDate\n';
    const rows = payments.map((p: any) =>
      `"${p.paymentNumber || ''}","${p.invoiceId || ''}",${p.amount || 0},"${p.paymentMethod || 'CASH'}","${p.paymentDate || ''}"`
    ).join('\n');

    const csvContent = headers + rows;

    return new Response(csvContent, {
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': 'attachment; filename="payments-export.csv"',
      },
    });
  } catch (error: any) {
    return new Response('Error generating CSV', { status: 500 });
  }
}
