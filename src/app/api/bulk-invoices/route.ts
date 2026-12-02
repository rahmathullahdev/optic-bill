import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { computeInvoiceTotals } from '@/lib/billing';

export async function POST(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  try {
    const body = await req.json();
    const customerId = body.customerId ? String(body.customerId) : null;
    const items = Array.isArray(body.items) ? body.items : [];
    if (!customerId || items.length === 0) return NextResponse.json({ success: false, message: 'Customer and items are required' }, { status: 400 });

    const customer: any = await SanityStore.fetchOne('customer', customerId);
    const lines: any[] = [];
    for (const item of items) {
      const product: any = await SanityStore.fetchOne('product', String(item.productId));
      if (!product) throw new Error(`Product not found: ${item.productId}`);
      const quantity = Math.max(1, Number(item.quantity) || 1);
      lines.push({ productId: String(product.id), productName: product.name, productSku: product.sku, quantity, price: Number(product.sellingPrice) || 0, gstPercent: Number(product.gstPercent) || 0, discountPercent: 0, employeeName: item.employeeName || null, snapshotName: product.name, snapshotSku: product.sku, snapshotPrice: Number(product.sellingPrice) || 0, snapshotTaxPercent: Number(product.gstPercent) || 0 });
    }

    const totals = computeInvoiceTotals(lines.map((l:any)=>({ productId:l.productId, quantity:l.quantity, price:l.price, gstPercent:l.gstPercent, discountPercent:0 })), { intraState: true, roundToRupee: true });
    const invoiceNumber = await nextDocumentNumber('invoice', 'INV', 1000);
    const invoice = await SanityStore.create('invoice', {
      invoiceNumber, customerId, customerName: customer?.fullName || customer?.name || 'Walk-in Customer', customerPhone: customer?.phone || '',
      items: lines, lines: totals.items, status: 'COMPLETED', paymentStatus: 'UNPAID', deliveryStatus: 'PENDING',
      subtotal: totals.grossAmount, taxTotal: totals.taxAmount, discountTotal: totals.discountAmount, grandTotal: totals.grandTotal,
      totalAmount: totals.grandTotal, finalAmount: totals.grandTotal, amountPaid: 0, paidAmount: 0, balanceAmount: totals.grandTotal,
      invoiceDate: new Date().toISOString(), createdAt: new Date().toISOString(), createdBy: auth.id,
    });

    for (const line of lines) {
      const product: any = await SanityStore.fetchOne('product', line.productId);
      const previousQuantity = Number(product?.stockQuantity ?? product?.stock ?? 0);
      const nextQuantity = Math.max(0, previousQuantity - line.quantity);
      await SanityStore.update('product', line.productId, { stockQuantity: nextQuantity, stock: nextQuantity });
      await SanityStore.create('inventoryMovement', { productId: line.productId, productName: line.productName, movementType: 'SALE', quantity: line.quantity, previousQuantity, newQuantity: nextQuantity, referenceId: invoice.id, referenceType: 'INVOICE', movementDate: new Date().toISOString(), createdBy: auth.id });
    }

    return NextResponse.json({ success: true, invoiceId: invoice.id, data: { invoiceId: invoice.id } });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}

