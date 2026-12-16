import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const status = searchParams.get('status');
    const paymentStatus = searchParams.get('paymentStatus');
    const deliveryStatus = searchParams.get('deliveryStatus');
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit')) || 10));
    const sortBy = searchParams.get('sortBy') || 'date';
    const sortDirection = searchParams.get('sortDirection') === 'asc' ? 'asc' : 'desc';

    let invoices = (await SanityStore.fetchAll('invoice')).map((inv: any) => {
      const grandTotal = Number(inv.grandTotal ?? inv.finalAmount ?? inv.totalAmount ?? 0);
      // Older invoices store the paid amount as `amountPaid`.
      const paidAmount = Number(inv.paidAmount ?? inv.amountPaid ?? 0);
      const balanceAmount = inv.balanceAmount !== undefined ? Number(inv.balanceAmount) : Math.max(0, grandTotal - paidAmount);
      const derivedPaymentStatus =
        inv.paymentStatus ||
        (inv.status === 'VOID' || inv.status === 'DRAFT'
          ? inv.status
          : balanceAmount <= 0
            ? 'PAID'
            : paidAmount > 0
              ? 'PARTIAL'
              : 'UNPAID');
      return {
        ...inv,
        grandTotal,
        paidAmount,
        balanceAmount,
        paymentStatus: derivedPaymentStatus,
        itemCount:
          inv.itemCount ??
          (Array.isArray(inv.items) && inv.items.length > 0
            ? inv.items.length
            : Array.isArray(inv.lines) && inv.lines.length > 0
              ? inv.lines.length
              : 0),
      };
    });
    if (status && status !== 'all') invoices = invoices.filter((inv: any) => inv.status === status);
    if (paymentStatus && paymentStatus !== 'all') {
      const target = paymentStatus.toUpperCase();
      invoices = invoices.filter((inv: any) => {
        const ps = String(inv.paymentStatus || '').toUpperCase();
        if (target === 'UNPAID' || target === 'PENDING') return ps === 'UNPAID' || ps === 'PENDING';
        return ps === target;
      });
    }
    if (deliveryStatus && deliveryStatus !== 'all') {
      invoices = invoices.filter((inv: any) => (inv.deliveryStatus || 'PENDING') === deliveryStatus);
    }
    // "Pending orders": money still owed, or lab/delivery work (a lab job or a
    // promised delivery date) not yet handed over. Plain paid counter sales
    // are not pending even though they never get a delivery status.
    if (['1', 'true'].includes(String(searchParams.get('pending') || ''))) {
      invoices = invoices.filter((inv: any) => {
        if (['VOID', 'CANCELLED', 'REFUNDED', 'DRAFT'].includes(String(inv.status || '').toUpperCase())) return false;
        if (inv.balanceAmount > 0) return true;
        const awaitingHandover = (inv.deliveryStatus || 'PENDING') !== 'DELIVERED';
        const hasWork = (Array.isArray(inv.labJobIds) && inv.labJobIds.length > 0) || !!inv.deliveryDate;
        return awaitingHandover && hasWork;
      });
    }
    if (search) invoices = invoices.filter((inv: any) => [inv.invoiceNumber, inv.customerName, inv.customerPhone].some((v) => String(v || '').toLowerCase().includes(search)));

    const sortKey = sortBy === 'customer' ? 'customerName' : sortBy === 'amount' ? 'grandTotal' : 'createdAt';
    invoices.sort((a: any, b: any) => {
      const av = a[sortKey] ?? a.invoiceDate ?? '';
      const bv = b[sortKey] ?? b.invoiceDate ?? '';
      return (String(av) > String(bv) ? 1 : String(av) < String(bv) ? -1 : 0) * (sortDirection === 'asc' ? 1 : -1);
    });

    const totalRecords = invoices.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
    let paged = invoices.slice((page - 1) * limit, page * limit);

    if (paged.some((inv: any) => !inv.itemCount)) {
      const allItems = await SanityStore.fetchAll('invoiceItem').catch(() => []);
      const countByInv = new Map<string, number>();
      for (const item of allItems) {
        const rawInvId = String(item?.invoiceId || '');
        if (!rawInvId) continue;
        const normalized = rawInvId.replace(/^invoice\./, '');
        countByInv.set(normalized, (countByInv.get(normalized) || 0) + 1);
      }
      paged = paged.map((inv: any) => {
        if (inv.itemCount > 0) return inv;
        const normalizedId = String(inv.id || inv._id || '').replace(/^invoice\./, '');
        return { ...inv, itemCount: countByInv.get(normalizedId) || 0 };
      });
    }

    return NextResponse.json({ success: true, data: paged, meta: { totalRecords, totalPages, currentPage: page, pageSize: limit } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const draftSchema = z.object({
      customerId: z.union([z.string(), z.number()]).transform((v) => String(v)).nullish(),
      items: z.array(z.record(z.unknown())).default([]),
      payments: z.array(z.record(z.unknown())).default([]),
      notes: z.string().nullish(),
      dueDate: z.string().nullish(),
    });

    const parsed = draftSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ success: false, message: 'Invalid invoice payload' }, { status: 400 });

    const draft = parsed.data;
    const invoiceNumber = await nextDocumentNumber('invoice', 'INV', 1000);
    const newInvoice = await SanityStore.create('invoice', {
      invoiceNumber, customerId: draft.customerId, items: draft.items, payments: draft.payments, notes: draft.notes, dueDate: draft.dueDate,
      status: 'DRAFT', totalAmount: 0, finalAmount: 0, grandTotal: 0, paidAmount: 0, balanceAmount: 0,
      invoiceDate: new Date().toISOString(), createdBy: authGuard.id,
    });
    return NextResponse.json({ success: true, data: newInvoice });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
