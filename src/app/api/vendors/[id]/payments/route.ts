import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { vendorLedger } from '@/lib/vendors/ledger';
import { PAYMENT_METHODS } from '@/lib/payment-methods';

const schema = z.object({
  amount: z.coerce.number().int().positive().max(1_000_000_000),
  method: z.enum(PAYMENT_METHODS).default('CASH'),
  paymentDate: z.string().optional(),
  referenceNumber: z.string().trim().max(80).optional(),
  purchaseId: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;
  try {
    const { id } = await params;
    const payments = await SanityStore.fetchAll('vendorPayment', 'vendorId == $id', { id });
    payments.sort((a: any, b: any) => String(b.paymentDate || b.createdAt).localeCompare(String(a.paymentDate || a.createdAt)));
    return NextResponse.json({ success: true, data: payments });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * POST /api/vendors/:id/payments — money paid to a supplier (paise). Optionally
 * tagged to one purchase bill. The vendor's running totals are refreshed from
 * the ledger afterwards.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;
  try {
    const { id } = await params;
    const vendor: any = await SanityStore.fetchOne('vendor', id);
    if (!vendor) return NextResponse.json({ success: false, message: 'Supplier not found' }, { status: 404 });

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid payment' }, { status: 400 });
    const body = parsed.data;

    let purchase: any = null;
    if (body.purchaseId) {
      purchase = await SanityStore.fetchOne('purchase', body.purchaseId);
      if (!purchase) return NextResponse.json({ success: false, message: 'Purchase bill not found' }, { status: 404 });
      if (String(purchase.vendorId || purchase.supplierId) !== String(vendor.id)) {
        return NextResponse.json({ success: false, message: 'That bill belongs to another supplier' }, { status: 400 });
      }
    }
    const paymentDate = body.paymentDate ? new Date(body.paymentDate) : new Date();
    if (Number.isNaN(paymentDate.getTime())) return NextResponse.json({ success: false, message: 'Invalid payment date' }, { status: 400 });

    const paymentNumber = await nextDocumentNumber('vendor-payment', 'VP', 1000);
    const now = new Date().toISOString();
    const payment = await SanityStore.create('vendorPayment', {
      paymentNumber,
      ...branchTag((await requestBranch(req)).branch),
      vendorId: String(vendor.id),
      vendorName: vendor.name || vendor.companyName,
      amount: body.amount,
      method: body.method,
      paymentDate: paymentDate.toISOString(),
      referenceNumber: body.referenceNumber || '',
      purchaseId: purchase ? String(purchase.id) : undefined,
      billNumber: purchase ? purchase.billNumber || purchase.purchaseOrderNumber : undefined,
      notes: body.notes || '',
      createdBy: authGuard.id,
      createdByName: authGuard.fullName || authGuard.email,
      createdAt: now,
    });

    if (purchase) {
      await SanityStore.update('purchase', purchase.id, { paidAmount: (Number(purchase.paidAmount) || 0) + body.amount, lastPaymentAt: now });
    }
    const ledger = await vendorLedger(String(vendor.id));
    await SanityStore.update('vendor', vendor.id, { totalPaid: ledger.summary.payments, balance: ledger.summary.balance, lastPaymentDate: now });

    return NextResponse.json({ success: true, data: { payment, summary: ledger.summary } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
