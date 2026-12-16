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
