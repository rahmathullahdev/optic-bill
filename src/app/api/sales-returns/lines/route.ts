import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadSalesReturnable } from '@/lib/returns/sales';

/** GET /api/sales-returns/lines?invoiceId= — the returnable lines of a bill, valued as the server will refund them. */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const invoiceId = new URL(req.url).searchParams.get('invoiceId') || '';
    const invoice: any = await SanityStore.fetchOne('invoice', invoiceId);
    if (!invoice) return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    const { lines, priorValue, grandTotal } = await loadSalesReturnable(invoice);
    const paidAmount = Number(invoice.paidAmount ?? invoice.amountPaid ?? 0);
    return NextResponse.json({
      success: true,
      data: {
        lines,
        invoice: {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          grandTotal,
          paidAmount,
          balanceAmount: Number(invoice.balanceAmount ?? Math.max(0, grandTotal - paidAmount)),
          returnedAmount: priorValue,
        },
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
