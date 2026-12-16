import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { belongsTo, loadBranches } from '@/lib/branches';
import { stockAt } from '@/lib/inventory/stock';
import { findUnits, usesUnits } from '@/lib/inventory/units';
import { SanityStore } from '@/lib/sanity/db';

const MAX = 2000;

/** POST { branchId, barcodes, productIds }: turns scanned barcodes, or products picked by name, into lines with the stock at that branch. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const body = await req.json().catch(() => ({}));
    const codes: string[] = (Array.isArray(body.barcodes) ? body.barcodes : []).map((c: unknown) => String(c).trim()).filter(Boolean);
    const productIds: string[] = (Array.isArray(body.productIds) ? body.productIds : []).map(String).slice(0, MAX);
    if (!codes.length && !productIds.length) return NextResponse.json({ success: false, message: 'Enter at least one barcode' }, { status: 400 });
    if (codes.length > MAX) return NextResponse.json({ success: false, message: `Up to ${MAX} barcodes at a time` }, { status: 400 });
    const all = await loadBranches();
    const branch = all.find((b) => b.id === body.branchId) || null;
    const here = belongsTo(all, branch?.id);
    const unique = [...new Set(codes)];
    const [byCode, units, picked] = await Promise.all([
      SanityStore.fetchAll<any>('product', 'barcode in $codes', { codes: unique }),
      findUnits('barcode in $codes', { codes: unique }),
      SanityStore.fetchMany<any>('product', productIds),
    ]);
    const unitProducts = await SanityStore.fetchMany<any>('product', units.map((u) => u.productId));
    const lines = new Map<string, { product: any; available: number; quantity: number; unitBarcodes: string[] }>();
    const invalid: { barcode: string; reason: string }[] = [];
    const lineFor = (product: any) => lines.get(product.id) || lines.set(product.id, { product, available: stockAt(product, { branch, all }), quantity: 0, unitBarcodes: [] }).get(product.id)!;
    for (const product of picked) lineFor(product).quantity = 1;
    for (const code of codes) {
      const unit = units.find((u) => u.barcode === code);
      const product = unit ? unitProducts.find((p) => p.id === unit.productId) : byCode.find((p) => p.barcode === code);
      if (!product) { invalid.push({ barcode: code, reason: 'Not found' }); continue; }
      if (unit && (unit.status !== 'AVAILABLE' || !here(unit))) { invalid.push({ barcode: code, reason: unit.status !== 'AVAILABLE' ? 'Not in stock' : `At ${unit.branchName || 'another branch'}` }); continue; }
      if (!unit && usesUnits(product)) { invalid.push({ barcode: code, reason: 'Scan the barcode of the piece, not of the product' }); continue; }
      const line = lineFor(product);
      if (unit && line.unitBarcodes.includes(code)) { invalid.push({ barcode: code, reason: 'Scanned twice' }); continue; }
      if (line.quantity >= line.available) { invalid.push({ barcode: code, reason: `Only ${line.available} in stock` }); continue; }
      line.quantity += 1;
      if (unit) line.unitBarcodes.push(code);
    }
    return NextResponse.json({ success: true, data: { lines: [...lines.values()].filter((l) => l.quantity > 0), invalid } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
