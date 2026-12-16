import { SanityStore } from '@/lib/sanity/db';

/**
 * Returns an invoice's line items. Newer invoices embed `items`; older /
 * seeded ones keep separate `invoiceItem` documents keyed by the invoice id
 * in one of three spellings ("1", "invoice.1", or the raw _id).
 */
export async function loadInvoiceItems(invoice: any): Promise<any[]> {
  const embedded = invoice?.items || invoice?.lines;
  if (Array.isArray(embedded) && embedded.length > 0) return embedded;
  const invId = String(invoice?.id || invoice?._id || '');
  if (!invId) return [];
  const numId = invId.replace(/^invoice\./, '');
  return SanityStore.fetchAll(
    'invoiceItem',
    `(invoiceId == $invId || invoiceId == $numId || invoiceId == $fullId)`,
    { invId, numId, fullId: 'invoice.' + numId }
  );
}
