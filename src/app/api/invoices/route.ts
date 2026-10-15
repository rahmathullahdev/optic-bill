import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search');
    const status = searchParams.get('status');

    const filters: string[] = [];
    const params: Record<string, any> = {};

    if (status && status !== 'all') {
      filters.push(`status == $status`);
      params.status = status;
    }

    if (search) {
      filters.push(`(invoiceNumber match $search || customerName match $search || customerPhone match $search)`);
      params.search = `*${search}*`;
    }

    const filterStr = filters.join(' && ');
    const invoices = await SanityStore.fetchAll('invoice', filterStr, params);

    return NextResponse.json({
      success: true,
      data: invoices,
      meta: {
        totalRecords: invoices.length,
        totalPages: 1,
        currentPage: 1,
        pageSize: invoices.length || 50,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    // A draft invoice may be created, but its money fields are computed here.
    // Spreading the raw body last (as this route used to) let a client
    // overwrite totalAmount, paidAmount, balanceAmount and invoiceNumber.
    const draftSchema = z.object({
      customerId: z.string().nullish(),
      items: z.array(z.record(z.unknown())).default([]),
      payments: z.array(z.record(z.unknown())).default([]),
      notes: z.string().nullish(),
      dueDate: z.string().nullish(),
    });

    const parsed = draftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Invalid invoice payload' },
        { status: 400 }
      );
    }

    const draft = parsed.data;
    const invoiceNumber = await nextDocumentNumber('invoice', 'INV', 1000);

    const newInvoice = await SanityStore.create('invoice', {
      invoiceNumber,
      customerId: draft.customerId,
      items: draft.items,
      payments: draft.payments,
      notes: draft.notes,
      dueDate: draft.dueDate,
      status: 'DRAFT',
      totalAmount: 0,
      finalAmount: 0,
      grandTotal: 0,
      paidAmount: 0,
      balanceAmount: 0,
      invoiceDate: new Date().toISOString(),
      createdBy: authGuard.id,
    });

    return NextResponse.json({ success: true, data: newInvoice });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
