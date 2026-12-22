import { NextResponse } from 'next/server';
import { SanityStore, formatDoc } from '@/lib/sanity/db';
import type { Patch } from '@sanity/client';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { branchContext, branchTag } from '@/lib/branches';
import { linePieces, movementDoc, powerChange, stockOf, stockPatch } from '@/lib/inventory/stock';
import { takePowers } from '@/lib/inventory/powers';
import { findUnits, moveUnit } from '@/lib/inventory/units';
import { buildReturnableLines, returnLineTax, returnTotal, validateReturnLines, purchaseItemsToLines, ReturnLineInput } from '@/lib/returns/lines';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const get = (k: string) => (searchParams.get(k) || '').trim();
    const purchaseId = get('purchaseId');
    const vendorId = get('vendorId');
    const search = get('search');
    const dateFrom = get('dateFrom');
    const dateTo = get('dateTo');
    const paged = searchParams.has('page') || searchParams.has('limit');
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit')) || 20));
    const CREATED = 'coalesce(createdAt, _createdAt)';

    const filters: string[] = [];
    const params: Record<string, any> = {};
    if (purchaseId) { filters.push('purchaseId == $purchaseId'); params.purchaseId = purchaseId; }
    if (vendorId) { filters.push('vendorId == $vendorId'); params.vendorId = vendorId; }
    if (search) {
      search.split(/\s+/).filter(Boolean).slice(0, 5).forEach((word, i) => {
        params[`w${i}`] = `*${word}*`;
        filters.push(`(returnNumber match $w${i} || billNumber match $w${i} || purchaseOrderNumber match $w${i} || vendorName match $w${i} || debitNoteNumber match $w${i} || count(items[productName match $w${i}]) > 0)`);
      });
    }
    if (dateFrom) { filters.push(`${CREATED} >= $dateFrom`); params.dateFrom = dateFrom.length === 10 ? new Date(`${dateFrom}T00:00:00`).toISOString() : dateFrom; }
    if (dateTo) { filters.push(`${CREATED} <= $dateTo`); params.dateTo = dateTo.length === 10 ? new Date(`${dateTo}T23:59:59.999`).toISOString() : dateTo; }
    const filter = filters.join(' && ');

    if (!paged) {
      const returns = await SanityStore.fetchAll('purchaseReturn', filter, params);
      return NextResponse.json({ success: true, data: returns });
    }
    const { data, total } = await SanityStore.fetchPaged('purchaseReturn', filter, params, `order(${CREATED} desc)`, `[${(page - 1) * limit}...${page * limit}]`);
    return NextResponse.json({ success: true, data, meta: { totalRecords: total, totalPages: Math.max(1, Math.ceil(total / limit)), currentPage: page, pageSize: limit } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Records goods sent back to a supplier: validates against the bill (less
 * earlier returns), takes the items out of stock, and reduces the supplier's
 * purchase total and the GST claimed on the purchase.
 */
export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const purchaseId = String(body.purchaseId || '');
    if (!purchaseId) return NextResponse.json({ success: false, message: 'Purchase bill is required' }, { status: 400 });

    const purchase: any = await SanityStore.fetchOne('purchase', purchaseId);
    if (!purchase) return NextResponse.json({ success: false, message: 'Purchase bill not found' }, { status: 404 });
    if (String(purchase.status || 'COMPLETED').toUpperCase() === 'DRAFT') {
      return NextResponse.json({ success: false, message: 'Draft purchases have not been received; edit the draft instead' }, { status: 409 });
    }

    const prior = await SanityStore.fetchAll('purchaseReturn', 'purchaseId == $purchaseId', { purchaseId: purchase.id });
    const lines = purchaseItemsToLines(purchase.items, purchase.taxRule);
    const returnable = buildReturnableLines(lines, prior);
    const byProduct = new Map(lines.map((l) => [l.productId, l]));

    const requested: ReturnLineInput[] = (Array.isArray(body.items) ? body.items : []).map((it: any) => {
      const src = byProduct.get(String(it.productId));
      return {
        productId: String(it.productId || ''),
        productName: src?.productName || it.productName,
        quantity: Math.floor(Number(it.quantity) || 0),
        unitValue: src ? src.unitValue : 0,
        trackInventory: src?.trackInventory,
        gstPercent: src?.gstPercent || 0,
      };
    });
    const problem = validateReturnLines(requested, returnable);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });

    // The supplier gives back the goods value and the GST charged on it, so the
    // GST claimed on the purchase comes down by the same amount.
    const taxableAmount = returnTotal(requested);
    const taxTotal = requested.reduce((sum, r) => sum + returnLineTax(r), 0);
    const igst = purchase.taxRule === 'IGST' ? taxTotal : 0;
    const cgst = igst ? 0 : Math.round(taxTotal / 2);
    const returnAmount = taxableAmount + taxTotal;
    const now = new Date().toISOString();
    const vendorId = purchase.vendorId || purchase.supplierId;
    const productIds = requested.map((r) => r.productId);

    // Everything the return needs, read at once; then one write for the return, the stock,
    // the movements, the pieces, the supplier's totals and the bill.
    const [returnNumber, { branch }, products, allUnits, vendor] = await Promise.all([
      nextDocumentNumber('purchase-return', 'PR', 1000),
      branchContext(purchase.branchId),
      SanityStore.fetchMany<any>('product', productIds),
      findUnits('productId in $ids && purchaseId == $id && status == "AVAILABLE"', { ids: productIds, id: String(purchase.id) }),
      vendorId ? SanityStore.fetchOne<any>('vendor', String(vendorId)) : Promise.resolve(null),
    ]);
    const productOf = (id: string) => products.find((p: any) => p.id === id || p._id === id || p.sku === id);
    const powersBack = (productId: string, pieces: number) => {
      let left = (purchase.items || []).find((i: any) => String(i.productId) === productId && i.powers)?.powers;
      for (const r of prior as any[]) for (const i of r.items || []) if (String(i.productId) === productId && i.powers) left = powerChange(i.powers, left);
      return takePowers(left, pieces);
    };
    const moves = new Map(requested.map((r) => {
      const line = (purchase.items || []).find((i: any) => String(i.productId) === r.productId);
      const pieces = linePieces({ quantity: r.quantity, unitFactor: line?.unitFactor });
      return [r.productId, { pieces, powers: powersBack(r.productId, pieces) }];
    }));

    const returnDoc = SanityStore.newDoc('purchaseReturn', {
      returnNumber,
      ...branchTag(branch),
      status: 'COMPLETED',
      purchaseId: purchase.id,
      purchaseOrderNumber: purchase.purchaseOrderNumber,
      billNumber: purchase.billNumber,
      vendorId,
      vendorName: purchase.vendorName,
      items: requested.map((r) => ({ ...r, amount: r.unitValue * r.quantity, taxAmount: returnLineTax(r), powers: moves.get(r.productId)?.powers })),
      reason: String(body.reason || 'OTHER'),
      debitNoteNumber: String(body.debitNoteNumber || ''),
      taxableAmount,
      taxTotal,
      cgst,
      sgst: taxTotal - igst - cgst,
      igst,
      returnAmount,
      notes: String(body.notes || ''),
      createdBy: authGuard.id,
      createdAt: now,
    });

    let tx = SanityStore.transaction().create(returnDoc);
    for (const item of requested) {
      const product = productOf(item.productId);
      if (!product) continue;
      const tracked = item.trackInventory !== undefined ? item.trackInventory !== false : product.trackInventory !== false;
      if (!tracked) continue;
      const { pieces, powers } = moves.get(item.productId)!;
      const move = { delta: -Math.min(pieces, Math.max(0, stockOf(product))), branch, powers: powerChange(powers, undefined) };
      tx = tx.patch(product.id, (p: Patch) => stockPatch(p, product, move));
      tx = tx.create(movementDoc(product, move, { type: 'PURCHASE_RETURN', referenceType: 'PURCHASE_RETURN', referenceId: returnNumber, notes: `Purchase return ${returnNumber} against ${purchase.billNumber || purchase.purchaseOrderNumber || purchase.id}`, userId: authGuard.id }));
      for (const unit of allUnits.filter((u) => u.productId === product.id).slice(0, pieces)) {
        tx = moveUnit(tx, unit, 'PURCHASE_RETURN', `Returned to supplier, ${returnNumber}`, authGuard.id);
      }
    }
    if (vendor) {
      tx = tx.patch(vendor.id, (p: Patch) => p.set({
        totalPurchases: Math.max(0, (Number(vendor.totalPurchases) || 0) - returnAmount),
        totalReturns: (Number(vendor.totalReturns) || 0) + returnAmount,
        updatedAt: now,
      }));
    }
    tx = tx.patch(purchase.id, (p: Patch) => p.set({
      returnedAmount: (Number(purchase.returnedAmount) || 0) + returnAmount,
      lastReturnAt: now,
      hasReturns: true,
      updatedAt: now,
    }));
    await tx.commit();
    const newReturn = formatDoc(returnDoc);

    return NextResponse.json({ success: true, data: newReturn });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
