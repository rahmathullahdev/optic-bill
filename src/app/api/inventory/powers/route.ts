import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { requestBranch } from '@/lib/branches';
import { cleanPowers, hasPowerStock, isPowerKey, powerChange, powerTotal, type PowerQty } from '@/lib/inventory/powers';
import { movementDoc, stockAt, stockFields, stockOf } from '@/lib/inventory/stock';
import { SanityStore } from '@/lib/sanity/db';

const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** Lenses stocked by power, with the count of each. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const products = await SanityStore.fetchAll<any>('product', 'defined(powerStock)');
    return NextResponse.json({ success: true, data: products.filter(hasPowerStock).map((p) => ({
      id: p.id, name: p.name, sku: p.sku, brand: p.brand || p.attributes?.brand || '', sellingPrice: Number(p.sellingPrice) || 0, isActive: p.isActive !== false,
      powerStock: p.powerStock, powerStockAdd: p.powerStockAdd === true, stock: stockOf(p),
    })).sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

/** PUT { productId, powers, withAdd } sets the count of each power, and the total with it. { stop: true } goes back to one total. */
export async function PUT(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const body = await req.json().catch(() => ({}));
    const product = await SanityStore.fetchOne<any>('product', String(body.productId || ''));
    if (!product) return fail('Product not found', 404);
    if (body.stop === true) {
      await SanityStore.update('product', product.id, { powerStock: null, powerStockAdd: null });
      return NextResponse.json({ success: true, data: { total: stockOf(product) } });
    }
    const counted: PowerQty = { ...Object.fromEntries(Object.entries(body.powers || {}).filter(([k, q]) => isPowerKey(k) && Number(q) === 0).map(([k]) => [k, 0])), ...(cleanPowers(body.powers) || {}) };
    if (!Object.keys(counted).length) return fail('Enter the quantity of at least one power');
    if (product.unitBarcodes === true) return fail('This product has a barcode for each piece, so it cannot also be stocked by power');
    const at = await requestBranch(req);
    const delta = powerTotal(counted) - stockOf(product);
    if (stockAt(product, at) + delta < 0) return fail(`That would take ${-delta} from a branch with ${stockAt(product, at)} in stock`, 409);
    const changed = powerChange(product.powerStock || {}, counted);
    const move = { delta, branch: at.branch, powers: changed };
    await SanityStore.update('product', product.id, { ...stockFields(product, { delta, branch: at.branch }), powerStock: counted, powerStockAdd: body.withAdd === true });
    if (changed || delta) {
      await SanityStore.transaction().create(movementDoc(product, move, { type: delta < 0 ? 'ADJUSTMENT_SUBTRACT' : 'ADJUSTMENT_ADD', referenceType: 'ADJUSTMENT', notes: 'Stock counted by power', userId: auth.id })).commit();
    }
    return NextResponse.json({ success: true, data: { total: powerTotal(counted) } });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
