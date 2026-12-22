import { SanityStore } from '@/lib/sanity/db';
import type { Patch, Transaction } from '@sanity/client';
import type { Branch } from '@/lib/branches';
import { linePieces, movementDoc, powerChange, stockOf, stockPatch } from '@/lib/inventory/stock';
import type { PowerQty } from '@/lib/inventory/powers';
import { findUnits, moveUnit, newUnits, usesUnits } from '@/lib/inventory/units';
import { PurchaseItemInput, itemTotals, PurchaseTaxRule } from './totals';

export interface ReceiveContext {
  purchaseNumber: string;
  purchaseId?: string;
  taxRule?: PurchaseTaxRule;
  userId?: string;
  /** Where the goods arrive; stock is added there. */
  branch?: Branch | null;
  /** Products whose GST % is changed to the bill's; staff are asked for each bill. */
  updateGstOf?: string[];
}

const takesBillGst = (item: PurchaseItemInput, ctx: ReceiveContext) => item.gstPercent !== undefined && !!ctx.updateGstOf?.includes(item.productId);

/** The products of a bill, one read, by whichever id the lines carry. */
async function productsOf(ids: string[]) {
  const products = ids.length ? await SanityStore.fetchMany<any>('product', ids) : [];
  return (id: string) => products.find((p) => p.id === id || p._id === id || p.sku === id);
}

/** Price, code and tracking fields the bill writes onto the product. */
function priceFields(item: PurchaseItemInput, product: any, pieces: number, ctx: ReceiveContext): Record<string, any> {
  const patch: Record<string, any> = {};
  if (item.barcodeOption === 'SYSTEM') patch.unitBarcodes = true;
  if (item.barcodeOption) patch.barcodeNotRequired = item.barcodeOption === 'NONE';
  if (item.hsnCode && item.hsnCode !== product.hsnCode) patch.hsnCode = item.hsnCode;
  if (item.trackInventory !== undefined) patch.trackInventory = item.trackInventory;
  if (item.unitCost > 0) {
    // Store the effective (post-discount) purchase price as cost.
    const t = itemTotals(item, ctx.taxRule);
    patch.costPrice = pieces > 0 ? Math.round(t.taxable / pieces) : item.unitCost;
  }
  if (item.retailPrice !== undefined && item.retailPrice > 0) {
    if ((item.unitFactor || 1) > 1) patch.boxPrice = item.retailPrice;
    else {
      patch.sellingPrice = item.retailPrice;
      if (!product.mrp || Number(product.mrp) < item.retailPrice) patch.mrp = item.retailPrice;
    }
  }
  if (takesBillGst(item, ctx)) patch.gstPercent = item.gstPercent;
  return patch;
}

/**
 * Receives purchased items into stock: bumps product quantity, records an
 * inventory movement, and updates the product's purchase/retail price and
 * inventory tracking flag from the bill. Used when a purchase is saved as
 * completed and when a draft is completed later.
 *
 * Everything goes into `tx` (the caller's transaction, or a new one that is
 * committed here when none is given): one write for the whole bill, however
 * many lines it has. Only barcodes for per-piece products need requests of
 * their own, and those run for all lines at once.
 */
export async function receivePurchaseItems(items: PurchaseItemInput[], ctx: ReceiveContext, tx?: Transaction): Promise<Transaction> {
  const own = !tx;
  let t = tx || SanityStore.transaction();
  const now = new Date().toISOString();
  const lines = items.filter((item) => item.productId && item.quantity > 0);
  const productOf = await productsOf(lines.map((i) => i.productId));

  const prepared = lines.map((item) => {
    const product = productOf(item.productId);
    if (!product) return null;
    const tracked = item.trackInventory !== undefined ? item.trackInventory : product.trackInventory !== false;
    const pieces = linePieces(item);
    const move = { delta: pieces, branch: ctx.branch, powers: item.powers };
    const patch = priceFields(item, product, pieces, ctx);
    return { item, product, tracked, pieces, move, patch };
  }).filter((x): x is NonNullable<typeof x> => !!x);

  // Fresh barcodes for every per-piece product of the bill, requested together.
  const units = await Promise.all(prepared.map(({ product, tracked, pieces, patch }) =>
    tracked && usesUnits({ ...product, ...patch })
      ? newUnits(product, pieces, { branch: ctx.branch, note: `Received on ${ctx.purchaseNumber}`, by: ctx.userId, costPrice: patch.costPrice ?? product.costPrice, purchaseId: ctx.purchaseId, purchaseNumber: ctx.purchaseNumber })
      : Promise.resolve([])));

  prepared.forEach(({ product, tracked, move, patch }, i) => {
    if (tracked || Object.keys(patch).length) {
      t = t.patch(product.id, (p: Patch) => (tracked ? stockPatch(p, product, move) : p).set({ ...patch, updatedAt: now }));
    }
    if (tracked) {
      t = t.create(movementDoc(product, move, { type: 'PURCHASE', referenceType: 'PURCHASE', referenceId: ctx.purchaseNumber, notes: `Purchase ${ctx.purchaseNumber}`, userId: ctx.userId }));
      for (const unit of units[i]) t = t.create(unit);
    }
  });
  if (own) await t.commit();
  return t;
}

/** Adds a completed purchase to the supplier's running totals (into `tx`, or committed here). */
export async function creditVendorPurchase(vendorId: string | undefined, amount: number, tx?: Transaction): Promise<Transaction> {
  let t = tx || SanityStore.transaction();
  if (!vendorId) return t;
  const vendor = await SanityStore.fetchOne('vendor', String(vendorId));
  if (!vendor) return t;
  const now = new Date().toISOString();
  t = t.patch(vendor.id, (p: Patch) => p.setIfMissing({ totalPurchases: 0 }).inc({ totalPurchases: amount }).set({ lastPurchaseDate: now, updatedAt: now }));
  if (!tx) await t.commit();
  return t;
}

const mergePowers = (a?: PowerQty, b?: PowerQty): PowerQty | undefined => {
  if (!a || !b) return a || b;
  const out = { ...a };
  for (const [k, q] of Object.entries(b)) out[k] = (out[k] || 0) + q;
  return out;
};

/** One product's quantity/price delta between two versions of a bill. */
function indexItems(items: PurchaseItemInput[]) {
  const map = new Map<string, PurchaseItemInput>();
  for (const it of items) {
    if (!it.productId) continue;
    const cur = map.get(it.productId);
    map.set(it.productId, cur ? { ...it, quantity: cur.quantity + it.quantity, powers: mergePowers(cur.powers, it.powers) } : { ...it });
  }
  return map;
}

/**
 * Applies the stock and price effect of editing a completed bill: products
 * whose quantity went up are received for the difference, products whose
 * quantity went down (or were removed) are taken out of stock, and price
 * changes are written to the product. Every change leaves an inventory
 * movement of type PURCHASE_EDIT so the ledger explains the jump. All of it
 * goes into `tx` (or a new transaction committed here).
 */
export async function applyPurchaseEdit(oldItems: PurchaseItemInput[], newItems: PurchaseItemInput[], ctx: ReceiveContext, tx?: Transaction): Promise<Transaction> {
  const own = !tx;
  let t = tx || SanityStore.transaction();
  const before = indexItems(oldItems);
  const after = indexItems(newItems);
  const now = new Date().toISOString();
  const ids = Array.from(new Set([...before.keys(), ...after.keys()]));
  const productOf = await productsOf(ids);

  // Lines that grew are received like a new bill; the rest are worked out below.
  const grown: PurchaseItemInput[] = [];
  const shrunk: { productId: string; product: any; prev?: PurchaseItemInput; next?: PurchaseItemInput; delta: number }[] = [];
  for (const productId of ids) {
    const prev = before.get(productId);
    const next = after.get(productId);
    const delta = (next?.quantity || 0) - (prev?.quantity || 0);
    const product = productOf(productId);
    if (!product) continue;
    if (delta > 0 && next) grown.push({ ...next, quantity: delta, powers: powerChange(prev?.powers, next.powers) });
    else shrunk.push({ productId, product, prev, next, delta });
  }
  if (grown.length) t = await receivePurchaseItems(grown, { ...ctx, purchaseNumber: `${ctx.purchaseNumber} (edit)` }, t);

  // Pieces of this bill still in stock, for every product taken down, in one read.
  const pieceProducts = shrunk.filter(({ product }) => usesUnits(product)).map(({ product }) => product.id);
  const freeUnits = ctx.purchaseId && pieceProducts.length
    ? await findUnits('productId in $ids && purchaseId == $id && status == "AVAILABLE"', { ids: pieceProducts, id: ctx.purchaseId })
    : [];

  for (const { product, prev, next, delta } of shrunk) {
    const patch: Record<string, any> = {};
    const tracked = next?.trackInventory !== undefined ? next.trackInventory : product.trackInventory !== false;
    const powers = powerChange(prev?.powers, next?.powers);
    let move: { delta: number; branch?: Branch | null; powers?: PowerQty } | null = null;
    if ((delta < 0 || powers) && tracked) {
      const pieces = linePieces({ quantity: -delta, unitFactor: (next || prev)?.unitFactor });
      move = { delta: pieces ? -Math.min(pieces, Math.max(0, stockOf(product))) : 0, branch: ctx.branch, powers };
      t = t.create(movementDoc(product, move, { type: 'PURCHASE_EDIT', referenceType: 'PURCHASE', referenceId: ctx.purchaseNumber, notes: `Purchase ${ctx.purchaseNumber} edited: ${delta < 0 ? 'quantity reduced' : 'powers changed'}`, userId: ctx.userId }));
      if (pieces && ctx.purchaseId && usesUnits(product)) {
        for (const unit of freeUnits.filter((u) => u.productId === product.id).slice(-pieces)) t = moveUnit(t, unit, 'REMOVED', `Taken off purchase ${ctx.purchaseNumber}`, ctx.userId);
      }
    }
    if (next) {
      if (next.unitCost > 0 && next.unitCost !== prev?.unitCost) {
        const tt = itemTotals(next, ctx.taxRule);
        patch.costPrice = next.quantity > 0 ? Math.round(tt.taxable / linePieces(next)) : next.unitCost;
      }
      if (next.retailPrice !== undefined && next.retailPrice > 0 && next.retailPrice !== prev?.retailPrice) {
        patch[(next.unitFactor || 1) > 1 ? 'boxPrice' : 'sellingPrice'] = next.retailPrice;
      }
      if (takesBillGst(next, ctx)) patch.gstPercent = next.gstPercent;
    }
    if (move || Object.keys(patch).length) {
      const m = move;
      t = t.patch(product.id, (p: Patch) => (m ? stockPatch(p, product, m) : p).set({ ...patch, updatedAt: now }));
    }
  }
  if (own) await t.commit();
  return t;
}
