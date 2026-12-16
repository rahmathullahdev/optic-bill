import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { roundMoney } from '@/lib/billing';
import { tracksInventory } from '@/lib/products/product-type';

const voidSchema = z.object({
  reason: z.string().min(3).max(500).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;

    let reason: string | undefined;
    try {
      const parsed = voidSchema.safeParse(await req.json());
      reason = parsed.success ? parsed.data.reason : undefined;
    } catch {
      // An empty body is acceptable; the reason is simply omitted.
    }

    const invoice: any = await SanityStore.fetchOne('invoice', id);

    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    // Idempotency: this route previously restored stock on every call, so
    // voiding the same invoice twice (e.g. from both the list and the detail
    // page) silently doubled inventory.
    if (invoice.status === 'VOID') {
      return NextResponse.json({
        success: true,
        data: invoice,
        message: 'Invoice is already void',
      });
    }

    // A return already put its items back and refunded them; voiding the whole
    // bill on top would do both a second time.
    if ((Number(invoice.returnedAmount) || 0) > 0 || (await SanityStore.findWhere('salesReturn', 'invoiceId == $id', { id: String(invoice.id) }))) {
      return NextResponse.json({ success: false, message: 'This bill already has a sales return. Return the remaining items instead of voiding it.' }, { status: 409 });
    }

    for (const item of invoice.items || []) {
      if (!item.productId) continue;
      const product: any = await SanityStore.fetchOne('product', String(item.productId));
      if (!product || !tracksInventory(product)) continue;
      const currentStock = Number(product.stockQuantity ?? product.stock ?? 0) || 0;
      const restoredStock = currentStock + (Number(item.quantity) || 0);
      await SanityStore.update('product', product.id, { stockQuantity: restoredStock, stock: restoredStock });

      await SanityStore.create('inventoryMovement', {
        productId: product.id,
        productName: product.name,
        movementType: 'RETURN',
        quantityChange: Number(item.quantity) || 0,
        quantity: Number(item.quantity) || 0,
        previousQuantity: currentStock,
        newQuantity: restoredStock,
        notes: `Restored from voided invoice ${invoice.invoiceNumber || id}`,
        referenceId: invoice.invoiceNumber || id,
        referenceType: 'INVOICE',
        createdBy: authGuard.id,
        createdAt: new Date().toISOString(),
        movementDate: new Date().toISOString(),
        product: {
          id: product.id,
          name: product.name,
          sku: product.sku || '',
        },
      });
    }

    const grandTotal = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount) || 0;
    const paidAmount = Number(invoice.paidAmount) || 0;

    const updated = await SanityStore.update('invoice', id, {
      status: 'VOID',
      voidedAt: new Date().toISOString(),
      voidedBy: authGuard.id,
      voidReason: reason,
      // Payments are marked refunded so the UI reflects reality instead of
      // claiming a void both restored stock and reversed the money.
      payments: (invoice.payments || []).map((p: any) => ({
        ...p,
        status: 'REFUNDED',
        refundedAt: new Date().toISOString(),
        refundedBy: authGuard.id,
      })),
      refundAmount: paidAmount,
    });

    // Reverse the customer ledger that checkout incremented.
    if (invoice.customerId) {
      const customer: any = await SanityStore.fetchOne('customer', String(invoice.customerId));
      if (customer) {
        await SanityStore.update('customer', customer.id, {
          totalPurchases: roundMoney(
            Math.max(0, (Number(customer.totalPurchases) || 0) - grandTotal)
          ),
          balance: roundMoney(Math.max(0, (Number(customer.balance) || 0) - (Number(invoice.balanceAmount) || 0))),
        });
      }
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}