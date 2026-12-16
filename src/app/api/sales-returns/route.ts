import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { returnTotal, validateReturnLines, ReturnLineInput } from '@/lib/returns/lines';
import { loadSalesReturnable, returnsEverything } from '@/lib/returns/sales';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const invoiceId = searchParams.get('invoiceId');
    const filter = invoiceId ? 'invoiceId == $invoiceId' : '';
    const returns = await SanityStore.fetchAll('salesReturn', filter, invoiceId ? { invoiceId } : {});
    return NextResponse.json({ success: true, data: returns });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Records a sales return against an invoice: validates quantities against
 * what was sold (less earlier returns), restores stock for tracked items,
 * and stamps the invoice with the returned amount.
 *
 * Lines are valued at what the customer paid for them (after line discount,
 * GST included). When the return takes back the last of the bill's items the
 * value is whatever is left of the grand total, so invoice-level discounts,
 * coupons and round-off net out exactly; a partial return never adjusts them.
 */
export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN', 'CASHIER']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const invoiceId = String(body.invoiceId || '');
    if (!invoiceId) return NextResponse.json({ success: false, message: 'Invoice is required' }, { status: 400 });

    const invoice: any = await SanityStore.fetchOne('invoice', invoiceId);
    if (!invoice) return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    if (invoice.status === 'VOID') return NextResponse.json({ success: false, message: 'This invoice is void' }, { status: 409 });

    const { lines: returnable, priorValue, grandTotal } = await loadSalesReturnable(invoice);
    const byProduct = new Map(returnable.map((l) => [l.productId, l]));

    const requested: ReturnLineInput[] = (Array.isArray(body.items) ? body.items : []).map((it: any) => {
      const src = byProduct.get(String(it.productId));
      return {
        productId: String(it.productId || ''),
        productName: src?.productName || it.productName,
        quantity: Math.floor(Number(it.quantity) || 0),
        unitValue: src ? src.unitValue : Math.max(0, Math.round(Number(it.unitValue ?? it.unitPrice) || 0)),
      };
    });
    const problem = validateReturnLines(requested, returnable);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });

    const remainingValue = Math.max(0, grandTotal - priorValue);
    const returnValue = returnsEverything(returnable, requested) ? remainingValue : Math.min(returnTotal(requested), remainingValue);
    const refundAmount = returnValue;
    const returnNumber = await nextDocumentNumber('return', 'RET', 1000);
    const now = new Date().toISOString();

    const newReturn = await SanityStore.create('salesReturn', {
      returnNumber,
      status: 'APPROVED',
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerId: invoice.customerId || null,
      customerName: invoice.customerName || null,
      items: requested.map((r) => ({ ...r, amount: r.unitValue * r.quantity })),
      reason: String(body.reason || 'OTHER'),
      refundMethod: String(body.refundMethod || 'CASH'),
      returnValue,
      refundAmount,
      notes: String(body.notes || ''),
      createdBy: authGuard.id,
      createdAt: now,
    });

    // Restore returned stock (tracked items only) and record the movement.
    for (const item of requested) {
      const product = await SanityStore.fetchOne('product', item.productId);
      if (!product) continue;
      if (product.trackInventory === false || product.isLabOrderItem === true) continue;
      const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
      const newStock = currentStock + item.quantity;
      await SanityStore.update('product', product.id, { stockQuantity: newStock, stock: newStock });
      await SanityStore.create('inventoryMovement', {
        productId: product.id,
        productName: product.name,
        movementType: 'RETURN',
        quantityChange: item.quantity,
        quantity: item.quantity,
        previousQuantity: currentStock,
        newQuantity: newStock,
        notes: `Sales return ${returnNumber} against ${invoice.invoiceNumber || invoice.id}`,
        referenceId: returnNumber,
        referenceType: 'RETURN',
        createdBy: authGuard.id,
        createdAt: now,
        movementDate: now,
        product: { id: product.id, name: product.name, sku: product.sku || '' },
      });
    }

    await SanityStore.update('invoice', invoice.id, {
      returnedAmount: priorValue + returnValue,
      lastReturnAt: now,
      hasReturns: true,
    });

    return NextResponse.json({ success: true, data: newReturn });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
