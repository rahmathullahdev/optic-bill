import { SanityStore } from '@/lib/sanity/db';
import { PurchaseItemInput, itemTotals, PurchaseTaxRule } from './totals';

/**
 * Receives purchased items into stock: bumps product quantity, records an
 * inventory movement, and updates the product's purchase/retail price and
 * inventory tracking flag from the bill. Used when a purchase is saved as
 * completed and when a draft is completed later.
 */
export async function receivePurchaseItems(
  items: PurchaseItemInput[],
  ctx: { purchaseNumber: string; taxRule?: PurchaseTaxRule; userId?: string }
) {
  const now = new Date().toISOString();
  for (const item of items) {
    if (!item.productId || item.quantity <= 0) continue;
    const product = await SanityStore.fetchOne('product', item.productId);
    if (!product) continue;

    const patch: Record<string, any> = {};
    const tracked = item.trackInventory !== undefined ? item.trackInventory : product.trackInventory !== false;
    const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
    const newStock = tracked ? currentStock + item.quantity : currentStock;
    if (tracked) {
      patch.stockQuantity = newStock;
      patch.stock = newStock;
    }
    if (item.trackInventory !== undefined) patch.trackInventory = item.trackInventory;
    if (item.unitCost > 0) {
      // Store the effective (post-discount) purchase price as cost.
      const t = itemTotals(item, ctx.taxRule);
      patch.costPrice = item.quantity > 0 ? Math.round(t.taxable / item.quantity) : item.unitCost;
    }
    if (item.retailPrice !== undefined && item.retailPrice > 0) {
      patch.sellingPrice = item.retailPrice;
      if (!product.mrp || Number(product.mrp) < item.retailPrice) patch.mrp = item.retailPrice;
    }
    if (item.gstPercent !== undefined && Number(product.gstPercent ?? -1) !== item.gstPercent && item.gstPercent >= 0) {
      patch.gstPercent = item.gstPercent;
    }
    if (Object.keys(patch).length > 0) await SanityStore.update('product', product.id, patch);

    if (tracked) {
      await SanityStore.create('inventoryMovement', {
        productId: product.id,
        productName: product.name,
        movementType: 'PURCHASE',
        quantityChange: item.quantity,
        quantity: item.quantity,
        previousQuantity: currentStock,
        newQuantity: newStock,
        notes: `Purchase ${ctx.purchaseNumber}`,
        referenceId: ctx.purchaseNumber,
        referenceType: 'PURCHASE',
        createdBy: ctx.userId,
        createdAt: now,
        movementDate: now,
        product: { id: product.id, name: product.name, sku: product.sku || '' },
      });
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

/** One product's quantity/price delta between two versions of a bill. */
function indexItems(items: PurchaseItemInput[]) {
  const map = new Map<string, PurchaseItemInput>();
  for (const it of items) {
    if (!it.productId) continue;
    const cur = map.get(it.productId);
    map.set(it.productId, cur ? { ...it, quantity: cur.quantity + it.quantity } : { ...it });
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
  ctx: { purchaseNumber: string; taxRule?: PurchaseTaxRule; userId?: string }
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
      await receivePurchaseItems([{ ...next, quantity: delta }], { ...ctx, purchaseNumber: `${ctx.purchaseNumber} (edit)` });
      continue;
    }

    const patch: Record<string, any> = {};
    const tracked = next?.trackInventory !== undefined ? next.trackInventory : product.trackInventory !== false;
    if (delta < 0 && tracked) {
      const currentStock = Number(product.stockQuantity ?? product.stock ?? 0);
      const newStock = Math.max(0, currentStock + delta);
      patch.stockQuantity = newStock;
      patch.stock = newStock;
      await SanityStore.create('inventoryMovement', {
        productId: product.id,
        productName: product.name,
        movementType: 'PURCHASE_EDIT',
        quantityChange: newStock - currentStock,
        quantity: Math.abs(newStock - currentStock),
        previousQuantity: currentStock,
        newQuantity: newStock,
        notes: `Purchase ${ctx.purchaseNumber} edited: quantity reduced`,
        referenceId: ctx.purchaseNumber,
        referenceType: 'PURCHASE',
        createdBy: ctx.userId,
        createdAt: now,
        movementDate: now,
        product: { id: product.id, name: product.name, sku: product.sku || '' },
      });
    }
    if (next) {
      if (next.unitCost > 0 && next.unitCost !== prev?.unitCost) {
        const t = itemTotals(next, ctx.taxRule);
        patch.costPrice = next.quantity > 0 ? Math.round(t.taxable / next.quantity) : next.unitCost;
      }
      if (next.retailPrice !== undefined && next.retailPrice > 0 && next.retailPrice !== prev?.retailPrice) {
        patch.sellingPrice = next.retailPrice;
      }
    }
    if (Object.keys(patch).length > 0) await SanityStore.update('product', product.id, { ...patch, updatedAt: now });
  }
}
