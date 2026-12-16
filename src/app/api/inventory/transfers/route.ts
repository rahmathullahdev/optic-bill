import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadBranches } from '@/lib/branches';
import { IN_TRANSIT, stockAt, transferPatch } from '@/lib/inventory/stock';
import { branchTaxRule, transferTotals, type StockTransfer, type TransferLine } from '@/lib/inventory/transfers';
import { chooseUnits, findUnits, moveUnit, usesUnits } from '@/lib/inventory/units';
import { tracksInventory } from '@/lib/products/product-type';
import { parseRange } from '@/lib/reports';
import { SanityStore } from '@/lib/sanity/db';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';

const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

/** GET ?status=PENDING&search=&startDate=&endDate=: stock transfers between branches, newest first. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const params = new URL(req.url).searchParams;
    const status = params.get('status');
    const search = (params.get('search') || '').trim().toLowerCase();
    let rows = await SanityStore.fetchAll<StockTransfer>('stockTransfer', status ? 'status == $status' : '', status ? { status } : {});
    if (params.get('startDate')) {
      const range = parseRange(req.url);
      rows = rows.filter((t) => { const d = new Date(t.createdAt); return d >= range.start && d <= range.end; });
    }
    if (search) rows = rows.filter((t) => [t.transferNumber, t.billNumber, t.fromBranchName, t.toBranchName, t.comment, ...t.items.flatMap((i) => [i.productName, i.sku, i.barcode, ...(i.unitBarcodes || [])])].some((v) => String(v || '').toLowerCase().includes(search)));
    return NextResponse.json({ success: true, data: rows });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

const schema = z.object({
  fromBranchId: z.string().min(1, 'Choose the branch the goods leave'),
  toBranchId: z.string().min(1, 'Choose the branch the goods go to'),
  comment: z.string().trim().max(500).optional(),
  /** An inter-branch sale: prices and GST go on a bill. */
  billed: z.boolean().optional(),
  items: z.array(z.object({
    productId: z.string().min(1), quantity: z.number().int().min(1).max(9999),
    unitBarcodes: z.array(z.string()).optional(), price: z.number().int().min(0).optional(), gstPercent: z.number().min(0).max(50).optional(), hsnCode: z.string().max(20).optional(),
  })).min(1, 'Add at least one product').max(500),
});

/** Sends goods: they leave the first branch at once and reach the other when it receives them. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = schema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const body = parsed.data;
    if (body.fromBranchId === body.toBranchId) return fail('Choose two different branches');
    if (new Set(body.items.map((i) => i.productId)).size !== body.items.length) return fail('Each product can be on the transfer only once');
    const all = await loadBranches();
    const from = all.find((b) => b.id === body.fromBranchId);
    const to = all.find((b) => b.id === body.toBranchId && b.isActive);
    if (!from || !to) return fail('Branch not found', 404);

    const products = await SanityStore.fetchMany<any>('product', body.items.map((i) => i.productId));
    const pieceProducts = products.filter(usesUnits).map((p) => p.id);
    const units = pieceProducts.length ? await findUnits('productId in $ids && status == "AVAILABLE"', { ids: pieceProducts }) : [];
    const items: TransferLine[] = [];
    const moved: typeof units = [];
    for (const item of body.items) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) return fail('A product on this transfer was not found', 404);
      if (!tracksInventory(product)) return fail(`${product.name} has no stock count, so it cannot be transferred`);
      const have = stockAt(product, { branch: from, all });
      if (item.quantity > have) return fail(`Only ${have} of ${product.name} at ${from.name}`, 409);
      let unitBarcodes: string[] | undefined;
      if (usesUnits(product)) {
        const picked = chooseUnits(units, product.id, item.quantity, item.unitBarcodes || [], { branch: from, all });
        if (typeof picked === 'string') return fail(picked, 409);
        moved.push(...picked);
        unitBarcodes = picked.map((u) => u.barcode);
      }
      items.push({
        productId: product.id, productName: product.name, sku: product.sku, barcode: product.barcode, quantity: item.quantity, unitBarcodes,
        ...(body.billed ? { price: item.price ?? (Number(product.costPrice) || 0), gstPercent: item.gstPercent ?? (Number(product.gstPercent) || 0), hsnCode: item.hsnCode || product.hsnCode } : {}),
      });
    }

    const transferNumber = await nextDocumentNumber('stock-transfer', 'TR', 1000);
    let bill = {};
    if (body.billed) {
      const taxRule = branchTaxRule(from.gstNumber, to.gstNumber);
      const t = transferTotals(items, taxRule);
      bill = { billNumber: await nextDocumentNumber('branch-sale', 'IBS', 1000), taxRule, taxableTotal: t.taxableTotal, cgst: t.cgst, sgst: t.sgst, igst: t.igst, taxTotal: t.taxTotal, totalAmount: t.netAmount, fromGstin: from.gstNumber || undefined, toGstin: to.gstNumber || undefined };
    }
    const doc = SanityStore.newDoc('stockTransfer', {
      transferNumber, status: 'PENDING', fromBranchId: from.id, fromBranchName: from.name, toBranchId: to.id, toBranchName: to.name,
      items, comment: body.comment || undefined, ...bill, createdBy: auth.id, createdByName: auth.fullName || auth.email,
    });
    let tx: any = SanityStore.transaction().create(doc);
    for (const item of items) {
      const product = products.find((p) => p.id === item.productId);
      tx = tx.patch(product.id, (p: any) => transferPatch(p, product, item.quantity, from.stockKey, IN_TRANSIT));
    }
    for (const unit of moved) tx = moveUnit(tx, unit, 'IN_TRANSFER', `Sent to ${to.name}, ${transferNumber}`, auth.id);
    await tx.commit();
    return NextResponse.json({ success: true, data: { ...doc, id: doc._id } });
  } catch (error: any) {
    return fail(error?.statusCode === 409 ? 'One of these items was just sold or moved. Try again.' : error.message, error?.statusCode === 409 ? 409 : 500);
  }
}
