import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { customerPayments } from '@/lib/payments/customer-payments';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const methodFilter = searchParams.get('method');
    const statusFilter = searchParams.get('status');
    const hasPageParam = searchParams.has('page') || searchParams.has('limit');
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit')) || 20));

    const [payments, invoices, customers] = await Promise.all([
      SanityStore.fetchAll('payment'),
      SanityStore.fetchAllCached('invoice'),
      SanityStore.fetchAllCached('customer'),
    ]);
    const invoiceMap = new Map(invoices.map((i: any) => [String(i.id), i]));
    const customerMap = new Map(customers.map((c: any) => [String(c.id), c]));
    let data = customerPayments(invoices, payments).map((p: any) => {
      const invoice: any = invoiceMap.get(String(p.sourceId || p.invoiceId));
      const customer: any = customerMap.get(String(p.customerId || invoice?.customerId));
      const date = p.recordedAt || p.paymentDate || p.date || p.createdAt || new Date().toISOString();
      return {
        ...p,
        invoiceId: p.invoiceId || p.sourceId || invoice?.id,
        invoiceNumber: p.invoiceNumber || invoice?.invoiceNumber || '',
        customer: customer ? { id: customer.id, name: customer.fullName || customer.name, phone: customer.phone } : null,
        customerName: customer?.fullName || customer?.name || invoice?.customerName || 'Walk-in Customer',
        method: p.method || p.paymentMethod || 'CASH',
        paymentMethod: p.paymentMethod || p.method || 'CASH',
        date,
        createdAt: date,
        recordedBy: p.recordedBy || p.createdBy || 'System',
      };
    }).sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)));

    if (methodFilter && methodFilter !== 'all') {
      data = data.filter((p: any) => String(p.method || '').toUpperCase() === methodFilter.toUpperCase());
    }
    if (statusFilter && statusFilter !== 'all') {
      data = data.filter((p: any) => String(p.status || 'COMPLETED').toUpperCase() === statusFilter.toUpperCase());
    }
    if (search) {
      data = data.filter((p: any) =>
        [p.invoiceNumber, p.customerName, p.referenceNumber, p.method].some((v) =>
          String(v || '').toLowerCase().includes(search)
        )
      );
    }

    const totalRecords = data.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
    const paged = hasPageParam ? data.slice((page - 1) * limit, page * limit) : data;

    return NextResponse.json({
      success: true,
      data: paged,
      meta: { totalRecords, totalPages, currentPage: page, pageSize: hasPageParam ? limit : (totalRecords || 50) },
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
    const newPayment = await SanityStore.create('payment', {
      ...body,
      paymentDate: body.paymentDate || new Date().toISOString(),
      ...branchTag((await requestBranch(req)).branch),
    });
    return NextResponse.json({ success: true, data: newPayment });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
