/**
 * Customer payments live in two places: on the bill (`invoice.payments`) and as `payment` documents. Older bills have
 * only the documents, checkout writes only the bill, and a later balance payment writes both with one timestamp.
 */
export const paidOn = (p: any) => p.recordedAt || p.paymentDate || p.date || p.createdAt;
export const bareInvoiceId = (id: unknown) => String(id ?? '').replace(/^invoice\./, '');
/** The same for both copies of one payment, so it is counted once. */
export const paymentKey = (invoiceId: unknown, p: any) => `${bareInvoiceId(invoiceId)}|${new Date(paidOn(p)).getTime()}|${Number(p.amount) || 0}`;

/** A payment taken with the bill has no document of its own, so it is named after the bill and its place on it. */
const onBill = (invoice: any, p: any, n: number) => ({
  ...p, id: `${invoice.id}~${n}`, sourceType: 'INVOICE', direction: 'INFLOW', invoiceId: invoice.id, sourceId: invoice.id, invoiceNumber: invoice.invoiceNumber, customerId: invoice.customerId,
  branchId: p.branchId || invoice.branchId, recordedAt: paidOn(p) || invoice.invoiceDate || invoice.createdAt, createdAt: paidOn(p) || invoice.invoiceDate || invoice.createdAt,
});

/** Every customer payment once, wherever it is kept. One given back when its bill was cancelled shows as REFUNDED. */
export function customerPayments(invoices: any[], payments: any[]): any[] {
  const documents = new Map(payments.map((p) => [paymentKey(p.invoiceId || p.sourceId, p), p]));
  const givenBack = new Set<string>();
  const taken: any[] = [];
  for (const invoice of invoices) {
    if (String(invoice.status || '').toUpperCase() === 'DRAFT') continue;
    ((invoice.payments || []) as any[]).forEach((p, n) => {
      const key = paymentKey(invoice.id, p);
      if (!documents.has(key)) { if (Number(p.amount)) taken.push(onBill(invoice, p, n)); }
      else if (p.status === 'REFUNDED') givenBack.add(key);
    });
  }
  return [...payments.map((p) => (givenBack.has(paymentKey(p.invoiceId || p.sourceId, p)) ? { ...p, status: 'REFUNDED' } : p)), ...taken];
}

/** The payment a `bill~place` id from `customerPayments` stands for. */
export function paymentOnBill(invoice: any, id: string): any | null {
  const n = Number(id.slice(id.lastIndexOf('~') + 1));
  const p = (invoice?.payments || [])[n];
  return p ? onBill(invoice, p, n) : null;
}
