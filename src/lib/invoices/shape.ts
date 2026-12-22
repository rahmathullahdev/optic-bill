import { flatLineDiscount } from '@/lib/invoices/line-discount';

/**
 * The invoice as the browser sees it (GET /api/invoices/:id): lines and payments in one shape
 * whatever the age of the record, the customer's current details, and the money fields under
 * every name the screens use. Checkout returns the same shape, so the sale screen can print
 * without a second request.
 */
export function shapeInvoice(invoice: any, related: { items?: any[]; payments?: any[]; customer?: any } = {}) {
  const items = related.items ?? invoice.items ?? invoice.lines ?? [];
  const payments = related.payments ?? invoice.payments ?? [];
  const customer = related.customer ?? invoice.customer ?? null;
  const formattedLines = (items || []).map((item: any, idx: number) => ({
    id: item.id || item._id || String(idx),
    productId: item.productId,
    productSku: item.snapshotSku || item.sku || item.productSku || '',
    sku: item.snapshotSku || item.sku || item.productSku || '',
    productName: item.snapshotName || item.name || item.productName || `Item ${item.productId}`,
    name: item.snapshotName || item.name || item.productName || `Item ${item.productId}`,
    quantity: Number(item.quantity) || 1,
    unitPrice: Number(item.snapshotPrice ?? item.price ?? item.unitPrice ?? 0),
    price: Number(item.snapshotPrice ?? item.price ?? item.unitPrice ?? 0),
    gstPercent: Number(item.snapshotTaxPercent ?? item.gstPercent ?? 0),
    subtotal: Number(item.lineTotal ?? item.total ?? item.subtotal ?? 0),
    lineTotal: Number(item.lineTotal ?? item.total ?? item.subtotal ?? 0),
    discountPercent: Number(item.discountPercent ?? 0),
    flatDiscount: flatLineDiscount(item, invoice.comboByProduct?.[String(item.productId)]),
    nonChargeable: item.nonChargeable === true,
    // Prescription the lens was made to (snapshot taken at checkout).
    prescriptionId: item.prescriptionId || undefined,
    prescriptionNumber: item.prescriptionNumber || undefined,
    rxEyes: item.rxEyes || undefined,
    rxPower: item.rxPower || undefined,
    wearing: item.wearing || undefined,
    hsnCode: item.hsnCode || undefined,
    saleUnit: item.saleUnit || undefined,
    unitFactor: item.unitFactor || undefined,
    powers: item.powers || undefined,
    unitBarcodes: item.unitBarcodes || undefined,
  }));

  const formattedPayments = (payments || []).map((p: any, idx: number) => ({
    id: p.id || p._id || String(idx),
    amount: Number(p.amount) || 0,
    paymentMethod: p.paymentMethod || p.method || 'CASH',
    method: p.paymentMethod || p.method || 'CASH',
    referenceNumber: p.referenceNumber || p.reference || '',
    notes: p.notes || '',
    createdAt: p.createdAt || p.date || p.recordedAt || invoice.createdAt || new Date().toISOString(),
    date: p.date || p.createdAt || p.recordedAt || invoice.createdAt || new Date().toISOString(),
  }));

  let formattedCustomer = null;
  if (customer) {
    formattedCustomer = {
      id: customer.id || customer._id,
      name: customer.fullName || customer.name || invoice.customerName || 'Customer',
      fullName: customer.fullName || customer.name || invoice.customerName || 'Customer',
      phone: customer.phone || invoice.customerPhone || '',
      email: customer.email || '',
      address: customer.address || '',
      customerCode: customer.customerCode || '',
    };
  } else if (invoice.customerName) {
    formattedCustomer = {
      id: invoice.customerId || '',
      name: invoice.customerName,
      fullName: invoice.customerName,
      phone: invoice.customerPhone || '',
      email: '',
      address: '',
      customerCode: '',
    };
  }

  const grandTotal = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount ?? 0);
  const amountPaid = Number(invoice.amountPaid ?? invoice.paidAmount ?? 0);
  const balanceAmount = Number(invoice.balanceAmount ?? Math.max(0, grandTotal - amountPaid));

  return {
      ...invoice,
      subtotal: Number(invoice.subtotal ?? invoice.grossAmount ?? invoice.totalAmount ?? 0),
      taxTotal: Number(invoice.taxTotal ?? invoice.taxAmount ?? 0),
      discountTotal: Number(invoice.discountTotal ?? invoice.discountAmount ?? 0),
      grandTotal,
      finalAmount: grandTotal,
      amountPaid,
      paidAmount: amountPaid,
      balanceAmount,
      status: invoice.status || 'COMPLETED',
      paymentStatus: invoice.paymentStatus || (balanceAmount === 0 ? 'PAID' : 'PARTIAL'),
      lines: formattedLines,
      items: formattedLines,
      payments: formattedPayments,
      customer: formattedCustomer,
      customerName: formattedCustomer?.name || invoice.customerName || 'Walk-in Customer',
      customerPhone: formattedCustomer?.phone || invoice.customerPhone || '',
  };
}
