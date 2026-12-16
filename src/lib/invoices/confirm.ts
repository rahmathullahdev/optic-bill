import type { Patch } from '@sanity/client';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { messageAboutBill } from '@/lib/messages/send';
import { isOrder } from '@/lib/invoices/stage';

/**
 * Turns a booked order into a sale: it gets its bill number and today's bill
 * date, and from now on counts in sales, GST and dues. Its lab jobs and piece
 * barcodes take the bill number too. Does nothing to a bill that is a sale already.
 */
export async function confirmSale(invoiceId: string, userId: string): Promise<{ invoiceNumber: string; orderNumber: string } | null> {
  const { data: [invoice] } = await SanityStore.fetchPaged<any>('invoice', '_id in [$id, "invoice." + $id]', { id: invoiceId }, 'order(_createdAt desc)', '[0...1]', '{..., "rev": _rev}');
  if (!invoice || !isOrder(invoice) || ['VOID', 'CANCELLED', 'REFUNDED'].includes(String(invoice.status))) return null;

  const [jobs, units, invoiceNumber] = await Promise.all([
    SanityStore.fetchAll<any>('labJob', 'invoiceId == $id', { id: String(invoice.id) }),
    SanityStore.fetchAll<any>('stockUnit', 'invoiceId == $id', { id: String(invoice.id) }),
    nextDocumentNumber('invoice', 'INV', 1000),
  ]);
  const now = new Date().toISOString();
  const orderNumber = invoice.orderNumber || invoice.invoiceNumber;
  const tx = SanityStore.transaction();
  // The revision check stops two counters confirming one order with two numbers.
  tx.patch(invoice._id || invoice.id, (p: Patch) => p.ifRevisionId(invoice.rev).set({ saleStage: 'SALE', invoiceNumber, orderNumber, invoiceDate: now, confirmedAt: now, confirmedBy: userId, updatedAt: now }));
  for (const doc of [...jobs, ...units]) tx.patch(doc._id || doc.id, (p: Patch) => p.set({ invoiceNumber, updatedAt: now }));
  await tx.commit();
  messageAboutBill('INVOICE', String(invoice.id));
  return { invoiceNumber, orderNumber };
}
