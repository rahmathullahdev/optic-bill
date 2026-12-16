import { allocateDocumentNumbers, SanityStore } from '@/lib/sanity/db';
import { branchTag, type Branch, type BranchContext, belongsTo } from '@/lib/branches';
import { BARCODE_START } from '@/lib/products/barcode';

/**
 * One record per physical piece, for products switched to "separate barcode
 * for each piece". The product's own count stays the stock figure; pieces say
 * which one was sold, returned or moved, and when.
 */
export const UNIT_STATUS = {
  AVAILABLE: 'Available', SOLD: 'Sold', IN_TRANSFER: 'In transfer', PURCHASE_RETURN: 'Returned to supplier',
  DAMAGED: 'Damaged', LOST: 'Lost', REMOVED: 'Removed',
} as const;
export type UnitStatus = keyof typeof UNIT_STATUS;

export interface UnitEvent { at: string; status: UnitStatus; note: string; by?: string }
export interface StockUnit {
  id: string; _id: string; barcode: string; productId: string; productName: string; status: UnitStatus;
  branchId?: string; branchName?: string; costPrice?: number; purchaseId?: string; purchaseNumber?: string; invoiceId?: string; invoiceNumber?: string;
  printedAt?: string | null; createdAt: string; history: UnitEvent[]; rev?: string;
}

export const usesUnits = (product: any): boolean => product?.unitBarcodes === true;

const REV = '{ ..., "rev": _rev }';

/** Pieces matching a filter, oldest first. */
export async function findUnits(filter: string, params: Record<string, any>): Promise<StockUnit[]> {
  const { data } = await SanityStore.fetchPaged<StockUnit>('stockUnit', filter, params, 'order(createdAt asc, barcode asc)', '', REV);
  return data;
}

/** New piece records with fresh barcodes; `barcodes` uses the maker's own codes instead. */
export async function newUnits(product: any, quantity: number, info: { branch?: Branch | null; note: string; by?: string; costPrice?: number; purchaseId?: string; purchaseNumber?: string; barcodes?: string[] }) {
  if (quantity <= 0) return [];
  const codes = info.barcodes?.length ? info.barcodes.slice(0, quantity) : [];
  if (codes.length < quantity) {
    const [numbers] = await allocateDocumentNumbers([{ series: 'product-barcode', prefix: '', count: quantity - codes.length, start: BARCODE_START, width: 6 }]);
    codes.push(...numbers.map((n) => n.replace(/^-/, '')));
  }
  const now = new Date().toISOString();
  return codes.map((barcode) => SanityStore.newDoc('stockUnit', {
    barcode, productId: product.id, productName: product.name, status: 'AVAILABLE', ...branchTag(info.branch || null),
    costPrice: info.costPrice, purchaseId: info.purchaseId, purchaseNumber: info.purchaseNumber,
    history: [{ at: now, status: 'AVAILABLE', note: info.note, by: info.by }],
  }));
}

/** Codes already on a product or another piece. */
export async function takenBarcodes(codes: string[]): Promise<string[]> {
  const [products, units] = await Promise.all([
    SanityStore.fetchAll<any>('product', 'barcode in $codes', { codes }),
    SanityStore.fetchAll<any>('stockUnit', 'barcode in $codes', { codes }),
  ]);
  return [...products, ...units].map((d) => String(d.barcode));
}

/** Adds a status change to a transaction. Fails the whole write if someone else changed the piece first. */
export function moveUnit(tx: any, unit: StockUnit, status: UnitStatus, note: string, by?: string, set: Record<string, any> = {}) {
  const event: UnitEvent = { at: new Date().toISOString(), status, note, ...(by ? { by } : {}) };
  return tx.patch(unit._id, (p: any) => (unit.rev ? p.ifRevisionId(unit.rev) : p).set({ ...set, status, updatedAt: event.at, history: [...(unit.history || []), event] }));
}

/**
 * Chooses pieces for a sale or transfer: the scanned ones, then the oldest at
 * the branch. Returns fewer than asked when the product has stock from before
 * pieces were numbered. A scanned code that cannot be used comes back as text.
 */
export function chooseUnits(units: StockUnit[], productId: string, quantity: number, scanned: string[], ctx: BranchContext): StockUnit[] | string {
  const here = belongsTo(ctx.all, ctx.branch?.id);
  const free = units.filter((u) => u.productId === productId && u.status === 'AVAILABLE' && here(u));
  const chosen: StockUnit[] = [];
  for (const code of scanned) {
    const unit = free.find((u) => u.barcode === code);
    if (!unit) return `Barcode ${code} is not available at this branch`;
    if (!chosen.includes(unit)) chosen.push(unit);
  }
  if (chosen.length > quantity) return `${chosen.length} pieces were scanned but the quantity is ${quantity}`;
  for (const unit of free) { if (chosen.length >= quantity) break; if (!chosen.includes(unit)) chosen.push(unit); }
  return chosen;
}
