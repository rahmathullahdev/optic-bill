import type { Patch } from '@sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { branchTag, type Branch, type BranchContext } from '@/lib/branches';
import { hasPowerStock, type PowerQty } from '@/lib/inventory/powers';

/**
 * Where stock lives. `stockQuantity` is the whole shop's count and stays the
 * one number every screen can trust. `branchStock` holds the share of each
 * branch except the main one, plus goods on their way between branches; the
 * main branch has the rest. `powerStock` splits a lens by power.
 */
export const IN_TRANSIT = 'in_transit';

export const stockOf = (product: any): number => Number(product?.stockQuantity ?? product?.stock ?? 0) || 0;
/** Pieces a bill line moves: a box counts as the pieces inside it. */
export const linePieces = (line: any): number => (Number(line?.quantity) || 0) * (Number(line?.unitFactor) || 1);

const share = (product: any, key: string) => Number(product?.branchStock?.[key]) || 0;

/** Stock at one branch; the whole shop's when there are no branches. */
export function stockAt(product: any, { branch, all }: BranchContext): number {
  if (!branch) return stockOf(product);
  if (branch.stockKey) return share(product, branch.stockKey);
  return stockOf(product) - all.reduce((s, b) => s + (b.stockKey ? share(product, b.stockKey) : 0), 0) - share(product, IN_TRANSIT);
}

/** `powers` are signed changes like `delta`: negative when the goods leave. */
export interface StockMove { delta: number; branch?: Branch | null; powers?: PowerQty }

const powerDeltas = (move: StockMove): [string, number][] => Object.entries(move.powers || {}).filter(([, d]) => d !== 0);

/** The change from one set of powers to another: a sale goes from the line's powers to none, a purchase the other way. */
export function powerChange(before: PowerQty | undefined, after: PowerQty | undefined): PowerQty | undefined {
  const out: PowerQty = {};
  for (const k of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    const d = (after?.[k] || 0) - (before?.[k] || 0);
    if (d) out[k] = d;
  }
  return Object.keys(out).length ? out : undefined;
}

/** New field values after a move, for routes that write the product whole. */
export function stockFields(product: any, move: StockMove): Record<string, any> {
  const next = stockOf(product) + move.delta;
  const fields: Record<string, any> = { stockQuantity: next, stock: next };
  const key = move.branch?.stockKey;
  if (key) fields.branchStock = { ...(product.branchStock || {}), [key]: share(product, key) + move.delta };
  const powers = powerDeltas(move);
  if (powers.length) {
    fields.powerStock = { ...(product.powerStock || {}) };
    for (const [k, d] of powers) fields.powerStock[k] = Math.max(0, (Number(fields.powerStock[k]) || 0) + d);
  }
  return fields;
}

/** Adds to counters inside an object field that may not exist yet. */
function bump(p: Patch, product: any, field: 'branchStock' | 'powerStock', changes: [string, number][]): Patch {
  if (!changes.length) return p;
  const zero = Object.fromEntries(changes.map(([k]) => [k, 0]));
  const seeded = product[field] ? p.setIfMissing(Object.fromEntries(changes.map(([k]) => [`${field}.${k}`, 0]))) : p.setIfMissing({ [field]: zero });
  return seeded.inc(Object.fromEntries(changes.map(([k, d]) => [`${field}.${k}`, d])));
}

/** The same move as atomic increments, so two counters selling at once cannot overwrite each other. */
export function stockPatch(p: Patch, product: any, move: StockMove): Patch {
  const stock = stockOf(product);
  let q = p.setIfMissing({ stockQuantity: stock, stock }).inc({ stockQuantity: move.delta, stock: move.delta }).set({ updatedAt: new Date().toISOString() });
  if (move.branch?.stockKey) q = bump(q, product, 'branchStock', [[move.branch.stockKey, move.delta]]);
  return bump(q, product, 'powerStock', powerDeltas(move));
}

/** Moves stock between two places without changing the shop's total. */
export function transferPatch(p: Patch, product: any, quantity: number, from: string | null, to: string | null): Patch {
  const changes: [string, number][] = [];
  if (from) changes.push([from, -quantity]);
  if (to) changes.push([to, quantity]);
  return bump(p.set({ updatedAt: new Date().toISOString() }), product, 'branchStock', changes);
}

export interface MovementInfo {
  type: string;
  referenceType?: string;
  referenceId?: string | null;
  notes: string;
  userId?: string;
  extra?: Record<string, any>;
}

/** The stock history entry that goes with a move. */
export function movementDoc(product: any, move: StockMove, info: MovementInfo) {
  const now = new Date().toISOString();
  const previous = stockOf(product);
  return SanityStore.newDoc('inventoryMovement', {
    productId: product.id, productName: product.name, movementType: info.type,
    quantityChange: move.delta, quantity: Math.abs(move.delta), previousQuantity: previous, newQuantity: previous + move.delta,
    referenceType: info.referenceType, referenceId: info.referenceId ?? undefined, notes: info.notes,
    ...branchTag(move.branch || null), ...(move.powers ? { powers: move.powers } : {}),
    createdBy: info.userId, createdAt: now, movementDate: now,
    product: { id: product.id, name: product.name, sku: product.sku || '' },
    ...(info.extra || {}),
  });
}

/** Why these powers cannot be taken from stock, or null when they can. */
export function powerShortage(product: any, powers: PowerQty, label: (key: string) => string): string | null {
  if (!hasPowerStock(product)) return null;
  for (const [k, q] of Object.entries(powers)) {
    const have = Number(product.powerStock[k]) || 0;
    if (q > have) return `${product.name} ${label(k)}: ${have} in stock, ${q} needed`;
  }
  return null;
}
