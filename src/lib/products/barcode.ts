import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';

/**
 * Store-generated barcodes are plain 6-digit numbers (100001, 100002, ...),
 * short enough for small labels and for staff to type at the counter.
 * Numbers come from an atomic counter, and a code that is somehow already
 * on a product (e.g. typed by hand) is skipped.
 */
export const BARCODE_START = 100000;

export const isGeneratedBarcode = (code: unknown) => /^\d{6}$/.test(String(code ?? ''));

export async function nextBarcode(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = (await nextDocumentNumber('product-barcode', '', BARCODE_START, 6)).replace(/^-/, '');
    if (code.length > 6) throw new Error('Barcode series exhausted (999999 reached)');
    const clash = await SanityStore.findWhere('product', 'barcode == $code', { code });
    if (!clash) return code;
  }
  throw new Error('Could not allocate a free barcode');
}

/** The product (if any) that already carries this barcode, excluding `excludeId`. */
export async function productWithBarcode(code: string, excludeId?: string) {
  const c = String(code || '').trim();
  if (!c) return null;
  const hit = await SanityStore.findWhere('product', 'barcode == $code' + (excludeId ? ' && _id != $id' : ''), { code: c, id: excludeId || '' });
  return hit;
}

/** Lifecycle of a product's barcode sticker: not printed, printed, or confirmed on the shelf. */
export function barcodeStatus(p: { barcodePrinted?: boolean | null; barcodeConfirmedAt?: string | null }): 'PENDING_PRINT' | 'PRINTED' | 'CONFIRMED' {
  if (p?.barcodeConfirmedAt) return 'CONFIRMED';
  if (p?.barcodePrinted) return 'PRINTED';
  return 'PENDING_PRINT';
}
