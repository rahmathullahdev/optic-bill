import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { buildReturnableLines, returnTotal, validateReturnLines, purchaseItemsToLines, ReturnLineInput } from '@/lib/returns/lines';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const purchaseId = searchParams.get('purchaseId');
    const filter = purchaseId ? 'purchaseId == $purchaseId' : '';
    const returns = await SanityStore.fetchAll('purchaseReturn', filter, purchaseId ? { purchaseId } : {});
    return NextResponse.json({ success: true, data: returns });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Records goods sent back to a supplier: validates against the bill (less
 * earlier returns), takes the items out of stock, and reduces the supplier's
 * purchase total.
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
      };
    });
    const problem = validateReturnLines(requested, returnable);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });

    const returnAmount = returnTotal(requested);
    const returnNumber = await nextDocumentNumber('purchase-return', 'PR', 1000);
    const now = new Date().toISOString();
    const vendorId = purchase.vendorId || purchase.supplierId;

    const newReturn = await SanityStore.create('purchaseReturn', {
      returnNumber,
      status: 'COMPLETED',
      purchaseId: purchase.id,
      purchaseOrderNumber: purchase.purchaseOrderNumber,
      billNumber: purchase.billNumber,
      vendorId,
      vendorName: purchase.vendorName,
      items: requested.map((r) => ({ ...r, amount: r.unitValue * r.quantity })),
      reason: String(body.reason || 'OTHER'),
      debitNoteNumber: String(body.debitNoteNumber || ''),
      returnAmount,
      notes: String(body.notes || ''),
      createdBy: authGuard.id,
      createdAt: now,
    });

    for (const item of requested) {
      const product = await SanityStore.fetchOne('product', item.productId);
      if (!product) continue;
      const tracked = item.trackInventory !== undefined ? item.trackInventory !== false : product.trackInventory !== false;
      if (!tracked) continue;
      const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
      const newStock = Math.max(0, currentStock - item.quantity);
      await SanityStore.update('product', product.id, { stockQuantity: newStock, stock: newStock });
      await SanityStore.create('inventoryMovement', {
        productId: product.id,
        productName: product.name,
        movementType: 'PURCHASE_RETURN',
        quantityChange: -item.quantity,
        quantity: item.quantity,
        previousQuantity: currentStock,
        newQuantity: newStock,
        notes: `Purchase return ${returnNumber} against ${purchase.billNumber || purchase.purchaseOrderNumber || purchase.id}`,
        referenceId: returnNumber,
        referenceType: 'PURCHASE_RETURN',
        createdBy: authGuard.id,
        createdAt: now,
        movementDate: now,
        product: { id: product.id, name: product.name, sku: product.sku || '' },
      });
    }

    if (vendorId) {
      const vendor = await SanityStore.fetchOne('vendor', String(vendorId));
      if (vendor) {
        await SanityStore.update('vendor', vendor.id, {
          totalPurchases: Math.max(0, (Number(vendor.totalPurchases) || 0) - returnAmount),
          totalReturns: (Number(vendor.totalReturns) || 0) + returnAmount,
        });
      }
    }

    await SanityStore.update('purchase', purchase.id, {
      returnedAmount: (Number(purchase.returnedAmount) || 0) + returnAmount,
      lastReturnAt: now,
      hasReturns: true,
    });

    return NextResponse.json({ success: true, data: newReturn });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
