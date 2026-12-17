import { requireAuth, isAuthResponse } from '@/lib/auth';
import { invoiceDate, invoiceTotal, isVoid, loadInvoices } from '@/lib/reports';
import { invoiceBalance } from '@/lib/billing';
import { csvResponse, datedBetween, rupees } from '@/lib/reports/csv';
import { reportBranch } from '@/lib/branches';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const inPeriod = datedBetween(req);
    const status = (new URL(req.url).searchParams.get('status') || '').toUpperCase();
    const invoices = (await loadInvoices((await reportBranch(req)).only))
      .filter((i) => inPeriod(invoiceDate(i)?.toISOString()) && (!status || status === 'ALL' || String(i.paymentStatus || i.status || '').toUpperCase() === status))
      .sort((a, b) => String(b.invoiceDate || b.createdAt || '').localeCompare(String(a.invoiceDate || a.createdAt || '')));
    return csvResponse(
      ['InvoiceNumber', 'CustomerName', 'CustomerPhone', 'GrandTotal', 'PaidAmount', 'BalanceAmount', 'Status', 'InvoiceDate'],
      invoices.map((i) => {
        const grandTotal = invoiceTotal(i);
        const paidAmount = Number(i.paidAmount) || 0;
        const balance = isVoid(i) ? 0 : Math.max(0, invoiceBalance({ grandTotal, paidAmount, returnedAmount: Number(i.returnedAmount) || 0, refundedAmount: Number(i.refundedAmount) || 0 }));
        return [i.invoiceNumber, i.customerName, i.customerPhone, rupees(grandTotal), rupees(paidAmount), rupees(balance), i.status, i.invoiceDate || i.createdAt];
      }),
      'sales-export.csv',
    );
  } catch {
    return new Response('Error generating CSV', { status: 500 });
  }
}
