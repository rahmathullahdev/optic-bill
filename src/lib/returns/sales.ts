import { SanityStore } from '@/lib/sanity/db';
import { loadInvoiceItems } from '@/lib/invoices/items';
import { buildReturnableLines, invoiceItemsToLines, ReturnableLine, remainingQty } from './lines';

export interface SalesReturnable {
  lines: ReturnableLine[];
  /** Earlier returns recorded against the invoice */
  prior: any[];
  /** Value of goods already returned (paise) */
  priorValue: number;
  /** What the bill is worth once everything earlier was taken back */
  grandTotal: number;
}

/** Value of goods a recorded return took back (older docs only carry refundAmount). */
export function returnValueOf(r: any): number {
  return Number(r?.returnValue ?? r?.refundAmount ?? 0) || 0;
}

/** The invoice's lines with what can still be returned on each, from the stored items and earlier returns. */
export async function loadSalesReturnable(invoice: any): Promise<SalesReturnable> {
  const [items, prior] = await Promise.all([
    loadInvoiceItems(invoice),
    SanityStore.fetchAll('salesReturn', 'invoiceId == $invoiceId', { invoiceId: invoice.id }),
  ]);
  const lines = buildReturnableLines(invoiceItemsToLines(items, invoice.taxMode), prior);
  const priorValue = prior.reduce((s: number, r: any) => s + returnValueOf(r), 0);
  const grandTotal = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount ?? 0);
  return { lines, prior, priorValue, grandTotal };
}

/** True when, after `requested`, no line of the bill has anything left to return. */
export function returnsEverything(lines: ReturnableLine[], requested: { productId: string; quantity: number }[]): boolean {
  const remaining: Record<string, number> = {};
  for (const l of lines) remaining[l.productId] = (remaining[l.productId] || 0) + remainingQty(l);
  for (const r of requested) remaining[r.productId] = (remaining[r.productId] || 0) - Math.floor(Number(r.quantity) || 0);
  return Object.values(remaining).every((q) => q <= 0);
}
