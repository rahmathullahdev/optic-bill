import { NextResponse } from 'next/server';
import { SanityStore, formatDoc } from '@/lib/sanity/db';
import { categoryIdForms } from '@/lib/category-id';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { buildPurchaseFields, gstUpdates } from '@/lib/purchases/totals';
import { branchContext, branchTag } from '@/lib/branches';
import { powerProblem } from '@/lib/purchases/powers';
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
      // Bill header fields, or any line on the bill (product name / description / HSN).
      filters.push('(billNumber match $search || challanNumber match $search || purchaseOrderNumber match $search || vendorName match $search || count(items[productName match $search || description match $search || hsnCode match $search]) > 0)');
      params.search = `*${search}*`;
    }
    if (searchParams.get('edited') === '1') filters.push('defined(editHistory) && count(editHistory) > 0');
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    if (dateFrom) {
      filters.push('coalesce(purchaseDate, createdAt) >= $dateFrom');
      params.dateFrom = new Date(`${dateFrom.slice(0, 10)}T00:00:00`).toISOString();
    }
    if (dateTo) {
      filters.push('coalesce(purchaseDate, createdAt) <= $dateTo');
      params.dateTo = new Date(`${dateTo.slice(0, 10)}T23:59:59.999`).toISOString();
    }
    let purchases = await SanityStore.fetchAll('purchase', filters.join(' && '), params);

    // Product type: keep bills that have at least one line of that category.
    const productType = (searchParams.get('productType') || '').trim();
    if (productType) {
      const products = await SanityStore.fetchAll('product', '(categoryId in [$short, $long] || category == $cat || category->name == $cat)', { cat: productType, ...categoryIdForms(productType) });
      const ids = new Set(products.map((p: any) => String(p.id || p._id)));
      purchases = purchases.filter((p: any) => (Array.isArray(p.items) ? p.items : []).some((it: any) => ids.has(String(it.productId))));
    }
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

    const problem = powerProblem(computed.items);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });
    const [{ branch }, purchaseOrderNumber] = await Promise.all([
      branchContext(body.branchId || req.headers.get('x-branch-id')),
      nextDocumentNumber('purchase', 'PO', 1000),
    ]);
    const vendorId = body.vendorId || body.supplierId;
    const purchaseDoc = SanityStore.newDoc('purchase', {
      purchaseOrderNumber,
      purchaseDate: body.purchaseDate || new Date().toISOString(),
      vendorId,
      supplierId: vendorId,
      vendorName: body.vendorName,
      ...branchTag(branch),
      taxLedgerId: body.taxLedgerId || undefined,
      billNumber: body.billNumber,
      challanNumber: body.challanNumber,
      notes: body.notes,
      status,
      ...computed,
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
      // Stock and supplier totals move only for a completed bill; a draft is received later when it is completed.
      ...(status !== 'DRAFT' ? { receivedAt: new Date().toISOString() } : {}),
    });

    // The bill, the stock it brings, its movements and pieces, and the supplier's total: one write.
    let tx = SanityStore.transaction().create(purchaseDoc);
    if (status !== 'DRAFT') {
      tx = await receivePurchaseItems(computed.items, { purchaseNumber: purchaseOrderNumber, purchaseId: purchaseDoc._id, taxRule: computed.taxRule, userId: authGuard.id, branch, updateGstOf: gstUpdates(body) }, tx);
      tx = await creditVendorPurchase(vendorId, computed.netAmount, tx);
    }
    await tx.commit();

    return NextResponse.json({ success: true, data: formatDoc(purchaseDoc) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
