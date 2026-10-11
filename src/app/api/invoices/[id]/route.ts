import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const invoice = await SanityStore.fetchOne('invoice', id);
    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: invoice });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Fields a client is allowed to change on an existing invoice.
 *
 * Money fields (totalAmount, finalAmount, grandTotal, paidAmount,
 * balanceAmount, taxTotal, status, invoiceNumber, items) are deliberately NOT
 * editable: this route used to pass the raw request body straight to
 * SanityStore.update, so any caller could rewrite any invoice's amounts.
 * Adjustments must go through checkout / payments / void.
 */
const EDITABLE_FIELDS = ['notes', 'dueDate', 'deliveryStatus', 'customerId'] as const;

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    const invoice = await SanityStore.fetchOne('invoice', id);
    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    if ((invoice as any).status === 'VOID') {
      return NextResponse.json(
        { success: false, message: 'A voided invoice cannot be edited' },
        { status: 409 }
      );
    }

    const patchData: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (field in body) patchData[field] = body[field];
    }

    if (Object.keys(patchData).length === 0) {
      return NextResponse.json(
        { success: false, message: 'No editable fields supplied' },
        { status: 400 }
      );
    }

    const updated = await SanityStore.update('invoice', id, patchData);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
