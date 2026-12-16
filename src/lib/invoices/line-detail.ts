import { powerLabel, type PowerQty } from '@/lib/inventory/powers';

interface DetailLine { saleUnit?: string; unitFactor?: number; powers?: PowerQty; unitBarcodes?: string[]; rxPower?: unknown }

/** What a bill line says under the product name: box size, lens powers taken from stock, and piece barcodes. */
export function lineDetails(line: DetailLine): string[] {
  const out: string[] = [];
  if (line.saleUnit === 'BOX') out.push(`Box of ${line.unitFactor || 1}`);
  // A line made to a prescription already prints its power.
  if (line.powers && !line.rxPower) for (const [k, q] of Object.entries(line.powers)) if (q) out.push(`${powerLabel(k)} x ${q}`);
  if (line.unitBarcodes?.length) out.push(`Barcode ${line.unitBarcodes.join(', ')}`);
  return out;
}

/** Bill lines in the shape the printed invoice and receipt take. */
export const printableLines = (lines: any[] | undefined) => (lines || []).map((line) => ({
  product: { id: line.productId, name: line.productName || `Item ${line.productId}`, sku: line.productSku, sellingPrice: line.unitPrice } as any,
  quantity: line.quantity,
  details: lineDetails(line),
  hsnCode: line.hsnCode as string | undefined,
  gstPercent: line.gstPercent as number | undefined,
  prescriptionId: line.prescriptionId,
  rxEyes: line.rxEyes,
  rxPower: line.rxPower || null,
}));
