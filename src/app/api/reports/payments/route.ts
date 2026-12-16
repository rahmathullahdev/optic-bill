import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange, invoicesInRange, paymentsByMethod, loadInvoices } from '@/lib/reports';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const range = parseRange(req.url);
    const invoices = await loadInvoices((await reportBranch(req)).only);
    const scoped = invoicesInRange(invoices, range);

    // Only recorded payments are counted, and refunds are excluded. The old
    // implementation added an invoice's whole paidAmount to CASH whenever the
    // payments array was empty, which overstated cash and understated card/UPI.
    const totals = paymentsByMethod(scoped);

    const summary = Object.entries(totals).map(([paymentMethod, total]) => ({
      paymentMethod,
      total,
    }));

    return NextResponse.json({ success: true, data: summary });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}