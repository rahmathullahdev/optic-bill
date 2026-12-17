import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { invoiceBalance } from '@/lib/billing';
import { invoiceTotal, isRevenueBearing, loadInvoices } from '@/lib/reports';
import { csvResponse, datedBetween, rupees } from '@/lib/reports/csv';

/** Customers added in the period, each with all they have bought and still owe. */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const inPeriod = datedBetween(req);
    const [customers, invoices] = await Promise.all([SanityStore.fetchAll<any>('customer'), loadInvoices()]);
    const totals = new Map<string, { bought: number; owes: number }>();
    for (const i of invoices) {
      if (!i.customerId || !isRevenueBearing(i)) continue;
      const t = totals.get(String(i.customerId)) || { bought: 0, owes: 0 };
      const grandTotal = invoiceTotal(i);
      t.bought += grandTotal;
      t.owes += Math.max(0, invoiceBalance({ grandTotal, paidAmount: Number(i.paidAmount) || 0, returnedAmount: Number(i.returnedAmount) || 0, refundedAmount: Number(i.refundedAmount) || 0 }));
      totals.set(String(i.customerId), t);
    }
    return csvResponse(
      ['CustomerCode', 'Name', 'Phone', 'Email', 'City', 'TotalPurchases', 'Balance', 'AddedOn'],
      customers.filter((c) => inPeriod(c.createdAt || c._createdAt)).map((c) => {
        const t = totals.get(String(c.id));
        return [c.customerCode, c.fullName || c.name, c.phone, c.email, c.city, rupees(t?.bought), rupees(t?.owes), c.createdAt || c._createdAt];
      }),
      'customers-export.csv',
    );
  } catch {
    return new Response('Error generating CSV', { status: 500 });
  }
}
