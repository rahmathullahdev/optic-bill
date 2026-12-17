import { SanityStore } from '@/lib/sanity/db';
import type { Branch } from '@/lib/branches';
import { linePieces, movementDoc, powerChange, stockFields, stockOf } from '@/lib/inventory/stock';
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

/**
 * Receives purchased items into stock: bumps product quantity, records an
 * inventory movement, and updates the product's purchase/retail price and
 * inventory tracking flag from the bill. Used when a purchase is saved as
 * completed and when a draft is completed later.
 */
export async function receivePurchaseItems(
  items: PurchaseItemInput[],
  ctx: ReceiveContext
) {
  const now = new Date().toISOString();
  for (const item of items) {
    if (!item.productId || item.quantity <= 0) continue;
    const product = await SanityStore.fetchOne('product', item.productId);
    if (!product) continue;

    const patch: Record<string, any> = {};
    const tracked = item.trackInventory !== undefined ? item.trackInventory : product.trackInventory !== false;
    const pieces = linePieces(item);
    const move = { delta: pieces, branch: ctx.branch, powers: item.powers };
    if (tracked) Object.assign(patch, stockFields(product, move));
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
    if (Object.keys(patch).length > 0) await SanityStore.update('product', product.id, patch);

    if (tracked) {
      let tx = SanityStore.transaction().create(movementDoc(product, move, { type: 'PURCHASE', referenceType: 'PURCHASE', referenceId: ctx.purchaseNumber, notes: `Purchase ${ctx.purchaseNumber}`, userId: ctx.userId }));
      if (usesUnits({ ...product, ...patch })) {
        const units = await newUnits(product, pieces, { branch: ctx.branch, note: `Received on ${ctx.purchaseNumber}`, by: ctx.userId, costPrice: patch.costPrice ?? product.costPrice, purchaseId: ctx.purchaseId, purchaseNumber: ctx.purchaseNumber });
        for (const unit of units) tx = tx.create(unit);
      }
      await tx.commit();
    }
  }
}

/** Adds a completed purchase to the supplier's running totals. */
export async function creditVendorPurchase(vendorId: string | undefined, amount: number) {
  if (!vendorId) return;
  const vendor = await SanityStore.fetchOne('vendor', String(vendorId));
  if (!vendor) return;
  await SanityStore.update('vendor', vendor.id, {
    totalPurchases: (Number(vendor.totalPurchases) || 0) + amount,
    lastPurchaseDate: new Date().toISOString(),
  });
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
 * movement of type PURCHASE_EDIT so the ledger explains the jump.
 */
export async function applyPurchaseEdit(
  oldItems: PurchaseItemInput[],
  newItems: PurchaseItemInput[],
  ctx: ReceiveContext
) {
  const before = indexItems(oldItems);
  const after = indexItems(newItems);
  const now = new Date().toISOString();
  const ids = new Set([...before.keys(), ...after.keys()]);

  for (const productId of ids) {
    const prev = before.get(productId);
    const next = after.get(productId);
    const delta = (next?.quantity || 0) - (prev?.quantity || 0);
    const product = await SanityStore.fetchOne('product', productId);
    if (!product) continue;

    if (delta > 0 && next) {
      await receivePurchaseItems([{ ...next, quantity: delta, powers: powerChange(prev?.powers, next.powers) }], { ...ctx, purchaseNumber: `${ctx.purchaseNumber} (edit)` });
      continue;
    }

    const patch: Record<string, any> = {};
    const tracked = next?.trackInventory !== undefined ? next.trackInventory : product.trackInventory !== false;
    const powers = powerChange(prev?.powers, next?.powers);
    if ((delta < 0 || powers) && tracked) {
      const pieces = linePieces({ quantity: -delta, unitFactor: (next || prev)?.unitFactor });
      const move = { delta: pieces ? -Math.min(pieces, Math.max(0, stockOf(product))) : 0, branch: ctx.branch, powers };
      Object.assign(patch, stockFields(product, move));
      await SanityStore.create('inventoryMovement', movementDoc(product, move, { type: 'PURCHASE_EDIT', referenceType: 'PURCHASE', referenceId: ctx.purchaseNumber, notes: `Purchase ${ctx.purchaseNumber} edited: ${delta < 0 ? 'quantity reduced' : 'powers changed'}`, userId: ctx.userId }));
      if (pieces && ctx.purchaseId && usesUnits(product)) {
        const gone = (await findUnits('productId == $p && purchaseId == $id && status == "AVAILABLE"', { p: product.id, id: ctx.purchaseId })).slice(-pieces);
        if (gone.length) {
          let tx = SanityStore.transaction();
          for (const unit of gone) tx = moveUnit(tx, unit, 'REMOVED', `Taken off purchase ${ctx.purchaseNumber}`, ctx.userId);
          await tx.commit();
        }
      }
    }
    if (next) {
      if (next.unitCost > 0 && next.unitCost !== prev?.unitCost) {
        const t = itemTotals(next, ctx.taxRule);
        patch.costPrice = next.quantity > 0 ? Math.round(t.taxable / linePieces(next)) : next.unitCost;
      }
      if (next.retailPrice !== undefined && next.retailPrice > 0 && next.retailPrice !== prev?.retailPrice) {
        patch[(next.unitFactor || 1) > 1 ? 'boxPrice' : 'sellingPrice'] = next.retailPrice;
      }
      if (takesBillGst(next, ctx)) patch.gstPercent = next.gstPercent;
    }
    if (Object.keys(patch).length > 0) await SanityStore.update('product', product.id, { ...patch, updatedAt: now });
  }
}
