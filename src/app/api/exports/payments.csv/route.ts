import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { reportBranch } from '@/lib/branches';
import { csvResponse, datedBetween, rupees } from '@/lib/reports/csv';
import { customerPayments, paidOn } from '@/lib/payments/customer-payments';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const inPeriod = datedBetween(req);
    const { only } = await reportBranch(req);
    const [all, invoices] = await Promise.all([SanityStore.fetchAll<any>('payment'), SanityStore.fetchAll<any>('invoice')]);
    const bills = new Map(invoices.map((i) => [String(i.id), i]));
    const payments = customerPayments(invoices, all).filter(only).filter((p) => inPeriod(paidOn(p))).sort((a, b) => String(paidOn(b) || '').localeCompare(String(paidOn(a) || '')));
    return csvResponse(
      ['PaymentDate', 'InvoiceNumber', 'CustomerName', 'Amount', 'PaymentMethod', 'Reference', 'Status'],
      payments.map((p) => {
        const bill = bills.get(String(p.sourceId || p.invoiceId));
        return [paidOn(p), p.invoiceNumber || bill?.invoiceNumber, bill?.customerName || 'Walk-in Customer', rupees(p.amount), p.paymentMethod || p.method || 'CASH', p.referenceNumber, p.status || 'COMPLETED'];
      }),
      'payments-export.csv',
    );
  } catch {
    return new Response('Error generating CSV', { status: 500 });
  }
}
