import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { buildPurchaseFields } from '@/lib/purchases/totals';
import { receivePurchaseItems, creditVendorPurchase } from '@/lib/purchases/apply-stock';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');
    const vendorId = searchParams.get('vendorId');
    const filters: string[] = [];
    const params: Record<string, any> = {};
    if (status) {
      filters.push('status == $status');
      params.status = status.toUpperCase();
    }
    if (vendorId) {
      filters.push('(vendorId == $vendorId || supplierId == $vendorId)');
      params.vendorId = vendorId;
    }
    const search = (searchParams.get('search') || '').trim();
    if (search) {
      filters.push('(billNumber match $search || challanNumber match $search || purchaseOrderNumber match $search || vendorName match $search)');
      params.search = `*${search}*`;
    }
    const purchases = await SanityStore.fetchAll('purchase', filters.join(' && '), params);
    return NextResponse.json({ success: true, data: purchases });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const status = String(body.status || 'COMPLETED').toUpperCase();
    const computed = buildPurchaseFields(body);

    if (status !== 'DRAFT') {
      if (!body.vendorId && !body.supplierId) {
        return NextResponse.json({ success: false, message: 'Supplier is required' }, { status: 400 });
      }
      if (computed.items.length === 0) {
        return NextResponse.json({ success: false, message: 'Add at least one item' }, { status: 400 });
      }
    }

    const purchaseOrderNumber = await nextDocumentNumber('purchase', 'PO', 1000);
    const vendorId = body.vendorId || body.supplierId;
    const newPurchase = await SanityStore.create('purchase', {
      purchaseOrderNumber,
      purchaseDate: body.purchaseDate || new Date().toISOString(),
      vendorId,
      supplierId: vendorId,
      vendorName: body.vendorName,
      billNumber: body.billNumber,
      challanNumber: body.challanNumber,
      notes: body.notes,
      status,
      ...computed,
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
    });

    // Stock and supplier totals move only for a completed bill; a draft is
    // received later when it is completed.
    if (status !== 'DRAFT') {
      await receivePurchaseItems(computed.items, { purchaseNumber: purchaseOrderNumber, taxRule: computed.taxRule, userId: authGuard.id });
      await creditVendorPurchase(vendorId, computed.netAmount);
      await SanityStore.update('purchase', newPurchase.id, { receivedAt: new Date().toISOString() });
    }

    return NextResponse.json({ success: true, data: newPurchase });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
