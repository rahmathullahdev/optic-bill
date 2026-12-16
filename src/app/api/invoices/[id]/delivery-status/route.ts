import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { confirmSale } from '@/lib/invoices/confirm';
import { setInvoiceDeliveryStatus } from '@/lib/lab-jobs/sync';

/**
 * PUT /api/invoices/:id/delivery-status { deliveryStatus }
 * Marks the order pending / ready / delivered and moves its lab jobs with it,
 * so the Pending Orders menu and the Lab Jobs page always agree.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST', 'CASHIER']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const deliveryStatus = String(body.deliveryStatus || '').toUpperCase() as 'PENDING' | 'READY' | 'DELIVERED';
    if (!['PENDING', 'READY', 'DELIVERED'].includes(deliveryStatus)) {
      return NextResponse.json({ success: false, message: 'Invalid delivery status' }, { status: 400 });
    }
    const invoice: any = await SanityStore.fetchOne('invoice', id);
    if (!invoice) return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    if (['VOID', 'CANCELLED', 'REFUNDED'].includes(String(invoice.status))) {
      return NextResponse.json({ success: false, message: 'A voided or cancelled invoice cannot be delivered' }, { status: 409 });
    }
    const updated = await setInvoiceDeliveryStatus(invoice, deliveryStatus);
    // Handing an order over makes it a sale.
    const sale = deliveryStatus === 'DELIVERED' ? await confirmSale(invoice.id, authGuard.id) : null;
    return NextResponse.json({ success: true, data: { ...updated, ...(sale ? { ...sale, saleStage: 'SALE' } : {}) } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
