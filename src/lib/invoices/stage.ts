/** A bill is an order until the sale is confirmed, when the shop books orders first. Safe to import in the browser. */
export const isOrder = (invoice: { saleStage?: string | null } | null | undefined): boolean => invoice?.saleStage === 'ORDER';

/** Heading of the printed page. */
export const billTitle = (invoice: { saleStage?: string | null } | null | undefined): string => (isOrder(invoice) ? 'ORDER / ADVANCE RECEIPT' : 'TAX INVOICE');
