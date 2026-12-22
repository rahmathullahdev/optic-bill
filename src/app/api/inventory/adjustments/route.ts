import { NextResponse } from 'next/server';
import { SanityStore, formatDoc } from '@/lib/sanity/db';
import type { Patch } from '@sanity/client';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, requestBranch } from '@/lib/branches';
import { stockAt, stockFields } from '@/lib/inventory/stock';
import { isPowerKey, powerLabel, powerTotal } from '@/lib/inventory/powers';
import { findUnits, moveUnit, newUnits, usesUnits } from '@/lib/inventory/units';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const { productId, newQuantity, quantity, adjustmentType, reason, reasonCode, source } = body;

    const product: any = await SanityStore.fetchOne('product', String(productId));
    if (!product) {
      return NextResponse.json({ success: false, message: 'Product not found' }, { status: 404 });
    }

    // Counts and corrections are for the branch being worked in.
    const at = await requestBranch(req);
    const previousQuantity = stockAt(product, at);
    const powerKey = isPowerKey(String(body.powerKey || '')) ? String(body.powerKey) : null;
    const type = String(adjustmentType || 'ADJUSTMENT').toUpperCase();

    let nextQuantity: number;
    if (newQuantity !== undefined && newQuantity !== null && newQuantity !== '') {
      nextQuantity = Math.max(0, Number(newQuantity));
    } else {
      const rawQty = Number(quantity) || 0;
      const delta = Math.abs(rawQty);
      nextQuantity =
        type === 'IN'
          ? previousQuantity + delta
          : type === 'OUT'
            ? Math.max(0, previousQuantity - delta)
            : Math.max(0, previousQuantity + rawQty);
    }

    const diff = nextQuantity - previousQuantity;
    const movementType = type === 'IN' ? 'ADJUSTMENT_ADD' : type === 'OUT' ? 'ADJUSTMENT_SUBTRACT' : diff >= 0 ? 'ADJUSTMENT_ADD' : 'ADJUSTMENT_SUBTRACT';

    if (powerKey) {
      const have = Number(product.powerStock?.[powerKey]) || 0;
      if (have + diff < 0) return NextResponse.json({ success: false, message: `Only ${have} of ${powerLabel(powerKey)} in stock` }, { status: 409 });
    }
    const fields = stockFields(product, { delta: diff, branch: at.branch, powers: powerKey ? { [powerKey]: diff } : undefined });
    // Powers are a share of the total and cannot add up to more than it.
    if (product.powerStock && diff < 0 && powerTotal(fields.powerStock || product.powerStock) > fields.stockQuantity) {
      return NextResponse.json({ success: false, message: 'This lens is stocked by power. Choose which power to take out.' }, { status: 409 });
    }
    // The product, its pieces and the movement change in one write.
    const now = new Date().toISOString();
    let tx = SanityStore.transaction().patch(product.id, (p: Patch) => p.set({ ...fields, updatedAt: now }));

    // Products with a barcode per piece: the pieces follow the count.
    if (usesUnits(product) && diff !== 0) {
      if (diff > 0) {
        for (const doc of await newUnits(product, diff, { branch: at.branch, note: reason || 'Added by stock adjustment', by: authGuard.id })) tx = tx.create(doc);
      } else {
        const free = await findUnits('productId == $p && status == "AVAILABLE"', { p: product.id });
        const named = free.filter((u) => u.barcode === String(body.unitBarcode || ''));
        const gone = [...named, ...free.filter((u) => !named.includes(u))].slice(0, -diff);
        const code = String(reasonCode || '').toLowerCase();
        for (const unit of gone) tx = moveUnit(tx, unit, code === 'damage' ? 'DAMAGED' : code === 'loss' ? 'LOST' : 'REMOVED', reason || 'Stock adjustment', authGuard.id);
      }
    }

    const entryDoc = SanityStore.newDoc('inventoryMovement', {
      productId: product.id,
      productName: product.name,
      movementType,
      ...branchTag(at.branch),
      ...(powerKey ? { powers: { [powerKey]: diff } } : {}),
      quantityChange: diff,
      quantity: Math.abs(diff),
      previousQuantity,
      newQuantity: nextQuantity,
      referenceId: body.referenceId || null,
      notes: reason || 'Stock adjustment',
      // Machine-readable reason (damage, loss, expired, correction...) so reports
      // need not parse the free-text note.
      reasonCode: reasonCode ? String(reasonCode).toLowerCase() : null,
      source: source ? String(source).toUpperCase() : null,
      movementDate: now,
      createdBy: authGuard.id,
    });
    tx = tx.create(entryDoc);
    await tx.commit();
    const entry = formatDoc(entryDoc);

    return NextResponse.json({ success: true, data: { entry, newStock: nextQuantity } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
