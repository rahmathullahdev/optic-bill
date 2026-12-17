import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parsePaging, groqSlice, pagedMeta } from '@/lib/api/paging';
import { belongsTo, branchById, loadBranches, requestBranch } from '@/lib/branches';
import { movementDoc, stockAt, stockPatch } from '@/lib/inventory/stock';
import { findUnits, moveUnit, newUnits, UNIT_STATUS, usesUnits, type StockUnit, type UnitStatus } from '@/lib/inventory/units';
import { SanityStore } from '@/lib/sanity/db';

const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** GET ?search=&barcodes=&status=&productId=&printed=no: pieces that carry their own barcode, with their history. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const params = new URL(req.url).searchParams;
    const filters: string[] = [];
    const values: Record<string, any> = {};
    const search = (params.get('search') || '').trim();
    if (search) { filters.push('(barcode match $s || productName match $s || purchaseNumber match $s || invoiceNumber match $s)'); values.s = `*${search}*`; }
    // ?barcodes=a,b,c: these exact pieces, for checking a scanned list.
    const codes = (params.get('barcodes') || '').split(',').map((c) => c.trim()).filter(Boolean).slice(0, 200);
    if (codes.length) { filters.push('barcode in $codes'); values.codes = codes; }
    if (params.get('status')) { filters.push('status == $status'); values.status = params.get('status'); }
    if (params.get('productId')) { filters.push('productId == $p'); values.p = params.get('productId'); }
    if (params.get('printed') === 'no') filters.push('!defined(printedAt) && status == "AVAILABLE"');
    const paging = parsePaging(params, 50);
    const { data, total } = await SanityStore.fetchPaged<StockUnit>('stockUnit', filters.join(' && '), values, 'order(createdAt desc, barcode asc)', groqSlice(paging));
    const products = await SanityStore.fetchMany<any>('product', [...new Set(data.map((u) => u.productId))]);
    return NextResponse.json({ success: true, meta: pagedMeta(total, paging), data: data.map((u) => {
      const p = products.find((x) => x.id === u.productId);
      return { ...u, sku: p?.sku, sellingPrice: Number(p?.sellingPrice) || 0, mrp: Number(p?.mrp) || 0 };
    }) });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

/** POST { productId }: gives a barcode to every piece of this product in stock that has none yet, and switches it to piece barcodes. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const body = await req.json().catch(() => ({}));
    const product = await SanityStore.fetchOne<any>('product', String(body.productId || ''));
    if (!product) return fail('Product not found', 404);
    if (product.powerStock) return fail('This lens is stocked by power, so its pieces cannot have their own barcodes');
    const all = await loadBranches();
    const units = await findUnits('productId == $p && status == "AVAILABLE"', { p: product.id });
    const places = all.length ? all : [null];
    let made = 0;
    let tx = SanityStore.transaction();
    for (const branch of places) {
      const here = belongsTo(all, branch?.id);
      const missing = Math.min(2000 - made, stockAt(product, { branch, all }) - units.filter(here).length);
      for (const doc of await newUnits(product, missing, { branch, note: 'Barcode given to stock on hand', by: auth.id, costPrice: Number(product.costPrice) || undefined })) { tx = tx.create(doc); made += 1; }
    }
    if (made) await tx.commit();
    if (!usesUnits(product)) await SanityStore.update('product', product.id, { unitBarcodes: true });
    return NextResponse.json({ success: true, data: { created: made } });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

const MARKS: Record<string, { from: UnitStatus[]; to: UnitStatus; delta: number; reason: string; note: string }> = {
  damaged: { from: ['AVAILABLE'], to: 'DAMAGED', delta: -1, reason: 'damage', note: 'Marked damaged' },
  lost: { from: ['AVAILABLE'], to: 'LOST', delta: -1, reason: 'loss', note: 'Marked lost' },
  available: { from: ['DAMAGED', 'LOST', 'REMOVED'], to: 'AVAILABLE', delta: 1, reason: 'correction', note: 'Back in stock' },
};

/** PUT { ids, action: printed | damaged | lost | available, note }: damaged and lost pieces leave the stock count. */
export async function PUT(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const body = await req.json().catch(() => ({}));
    const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 500);
    if (!ids.length) return fail('Choose at least one piece');
    const units = await findUnits('_id in $ids', { ids });
    if (body.action === 'printed') {
      const now = new Date().toISOString();
      let tx = SanityStore.transaction();
      for (const u of units) tx = tx.patch(u._id, (p: any) => p.set({ printedAt: now }));
      if (units.length) await tx.commit();
      return NextResponse.json({ success: true, data: { changed: units.length } });
    }
    const mark = MARKS[String(body.action)];
    if (!mark) return fail('Unknown action');
    const unit = units[0];
    if (units.length !== 1) return fail('Change one piece at a time');
    if (!mark.from.includes(unit.status)) return fail(`This piece is ${UNIT_STATUS[unit.status].toLowerCase()}`, 409);
    const product = await SanityStore.fetchOne<any>('product', unit.productId);
    if (!product) return fail('Product not found', 404);
    const { all } = await requestBranch(req);
    const branch = branchById(all, unit.branchId);
    const note = `${mark.note}${body.note ? `: ${String(body.note).slice(0, 200)}` : ''}`;
    const move = { delta: mark.delta, branch };
    let tx: any = SanityStore.transaction().patch(product.id, (p: any) => stockPatch(p, product, move));
    tx = moveUnit(tx, unit, mark.to, note, auth.id);
    tx = tx.create(movementDoc(product, move, { type: mark.delta < 0 ? 'ADJUSTMENT_SUBTRACT' : 'ADJUSTMENT_ADD', referenceType: 'ADJUSTMENT', notes: `${note} (barcode ${unit.barcode})`, userId: auth.id, extra: { reasonCode: mark.reason } }));
    await tx.commit();
    return NextResponse.json({ success: true, data: { changed: 1 } });
  } catch (error: any) {
    return fail(error?.statusCode === 409 ? 'This piece was just sold or moved. Reload the page.' : error.message, error?.statusCode === 409 ? 409 : 500);
  }
}
