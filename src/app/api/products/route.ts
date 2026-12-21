import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { requestBranch } from '@/lib/branches';
import { stockFields } from '@/lib/inventory/stock';
import { findUnits, type StockUnit } from '@/lib/inventory/units';
import { categoryIdForms } from '@/lib/category-id';
import { nextBarcode, productWithBarcode } from '@/lib/products/barcode';
import { parsePaging, groqSlice, groqOrder, pagedMeta } from '@/lib/api/paging';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const categoryId = searchParams.get('categoryId');
    const search = (searchParams.get('search') || '').trim();
    const isActive = searchParams.get('isActive');
    const stockStatus = searchParams.get('stockStatus');

    const filters: string[] = [];
    const params: Record<string, any> = {};
    let piece: StockUnit | undefined;

    if (categoryId && categoryId !== 'all') {
      // products may store "1" or "category.1" — match both
      const { short, long } = categoryIdForms(categoryId);
      filters.push(`categoryId in [$catShort, $catLong]`);
      params.catShort = short;
      params.catLong = long;
    }
    if (search) {
      filters.push(`(name match $search || sku match $search || barcode match $search || brand match $search || attributes.brand match $search || trayNo match $search)`);
      params.search = `*${search}*`;
      // A piece's own barcode finds its product, and says which piece it was.
      if (/^[\w-]{4,}$/.test(search)) {
        [piece] = await findUnits('barcode == $code && status == "AVAILABLE"', { code: search });
        if (piece) { filters[filters.length - 1] = `(${filters[filters.length - 1]} || _id == $pieceProduct)`; params.pieceProduct = piece.productId; }
      }
    }
    if (isActive === 'true') filters.push('isActive != false');
    if (isActive === 'false') filters.push('isActive == false');

    // Same rule as lib/stock.ts: out <= 0, low <= minStockAlert (default 5), else in stock.
    const stockExpr = 'coalesce(stockQuantity, stock, 0)';
    const minExpr = 'coalesce(minStockAlert, 5)';
    if (stockStatus === 'out-of-stock') filters.push(`${stockExpr} <= 0`);
    if (stockStatus === 'low-stock') filters.push(`${stockExpr} > 0 && ${stockExpr} <= ${minExpr}`);
    if (stockStatus === 'in-stock') filters.push(`${stockExpr} > ${minExpr}`);
    // The Low Stock Alerts page's rule (lib/alerts.ts): none left, or at or under the product's own minimum (0 when none is set).
    if (stockStatus === 'alert') filters.push('(coalesce(stockQuantity, stock, 0) == 0 || coalesce(stockQuantity, stock, 0) <= coalesce(minStockAlert, 0))');

    // Prices arrive in rupees from the filter UI; stored prices are paise.
    for (const [name, field, op] of [['minPrice', 'sellingPrice', '>='], ['maxPrice', 'sellingPrice', '<='], ['minCost', 'costPrice', '>='], ['maxCost', 'costPrice', '<=']]) {
      const rupees = parseFloat(searchParams.get(name) || '');
      if (Number.isNaN(rupees)) continue;
      filters.push(`coalesce(${field}, 0) ${op} $${name}`);
      params[name] = Math.round(rupees * 100);
    }

    // Attribute filters: custom_<key>=<value>. Keys are restricted to identifier
    // characters because they are spliced into the query.
    let attrIdx = 0;
    searchParams.forEach((value, key) => {
      if (!key.startsWith('custom_') || !value || value === 'all') return;
      const attr = key.slice('custom_'.length);
      if (!/^[A-Za-z0-9_]+$/.test(attr)) return;
      const pname = `attr${attrIdx++}`;
      if (value === 'true') filters.push(`attributes.${attr} == true`);
      else if (value === 'false') filters.push(`(attributes.${attr} == false || !defined(attributes.${attr}))`);
      else {
        // Words match anywhere in the value; a size or a power must be exactly that one.
        const test = (field: string) => (/[a-z]/i.test(value) ? `${field} match $${pname}` : `${field} == $${pname}`);
        params[pname] = /[a-z]/i.test(value) ? `*${value}*` : value;
        filters.push(attr === 'brand' ? `(${test('brand')} || ${test('string(attributes.brand)')})` : test(`string(attributes.${attr})`));
      }
    });

    // Purchases → Exceptions: active products with no cost price or no selling price.
    if (searchParams.get('missingPrice') === '1') filters.push('isActive != false && (coalesce(costPrice, 0) <= 0 || coalesce(sellingPrice, 0) <= 0)');
    const trayNo = (searchParams.get('trayNo') || '').trim();
    if (trayNo) { filters.push('lower(trayNo) == $trayNo'); params.trayNo = trayNo.toLowerCase(); }
    const tracked = searchParams.get('trackInventory');
    if (tracked === 'yes') filters.push('trackInventory != false');
    if (tracked === 'no') filters.push('trackInventory == false');
    const negative = searchParams.get('negativeInventory');
    if (negative === 'yes') filters.push('allowNegativeInventory == true');
    if (negative === 'no') filters.push('allowNegativeInventory != true');

    // Supplier / bill / challan filters: products that appear on a matching
    // purchase (stock levels asked "what did we get from X / on bill Y").
    const vendorId = searchParams.get('vendorId');
    const purchaseRef = (searchParams.get('purchaseRef') || '').trim();
    if ((vendorId && vendorId !== 'all') || purchaseRef) {
      const pf: string[] = ["status != 'DRAFT'", "status != 'CANCELLED'"];
      const pp: Record<string, any> = {};
      if (vendorId && vendorId !== 'all') { pf.push('(vendorId == $vendorId || supplierId == $vendorId)'); pp.vendorId = vendorId; }
      if (purchaseRef) { pf.push('(billNumber match $pref || challanNumber match $pref || purchaseOrderNumber match $pref)'); pp.pref = `*${purchaseRef}*`; }
      const bills = await SanityStore.fetchAll<any>('purchase', pf.join(' && '), pp);
      const ids = Array.from(new Set(bills.flatMap((b: any) => (Array.isArray(b.items) ? b.items : []).map((i: any) => String(i.productId || '')).filter(Boolean))));
      filters.push('_id in $purchasedIds');
      params.purchasedIds = ids;
    }

    const paging = parsePaging(searchParams, 50);
    const order = groqOrder(
      searchParams.get('sort'),
      { createdAt: 'coalesce(createdAt, _createdAt)', name: 'lower(name)', price: 'coalesce(sellingPrice, 0)', stock: stockExpr },
      '_createdAt desc'
    );
    const filterStr = filters.join(' && ');
    // The page, and (for a paged list) the stock summary of the whole filtered set, together.
    const [{ data, total }, summary] = await Promise.all([
      SanityStore.fetchPaged<any>('product', filterStr, params, order, groqSlice(paging)),
      paging.enabled ? SanityStore.fetchPaged('product', filterStr, params, 'order(_createdAt desc)', '', '{ "s": coalesce(stockQuantity, stock, 0), "m": coalesce(minStockAlert, 5) }') : null,
    ]);
    for (const p of data) if (piece && p.id === piece.productId) p.matchedUnit = piece.barcode;

    // Stock summary of the whole filtered set (not just this page), for the list header cards.
    let stockCounts: { total: number; healthy: number; lowStock: number; outOfStock: number } | undefined;
    if (summary) {
      stockCounts = { total: summary.total, healthy: 0, lowStock: 0, outOfStock: 0 };
      for (const row of summary.data as any[]) {
        if (row.s <= 0) stockCounts.outOfStock += 1;
        else if (row.s <= row.m) stockCounts.lowStock += 1;
        else stockCounts.healthy += 1;
      }
    }

    return NextResponse.json({ success: true, data, meta: { ...pagedMeta(total, paging), stockCounts } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    if (!body.name) {
      return NextResponse.json({ success: false, message: 'Product name is required' }, { status: 400 });
    }

    if (!body.sku) {
      body.sku = await nextDocumentNumber('product-sku', 'SKU', 1000);
    }

    // Barcodes are 6-digit store numbers unless the product carries a real one.
    body.barcode = String(body.barcode || '').trim();
    if (body.barcode) {
      const clash = await productWithBarcode(body.barcode);
      if (clash) return NextResponse.json({ success: false, message: `Barcode ${body.barcode} is already used by "${clash.name}"` }, { status: 409 });
    } else {
      body.barcode = await nextBarcode();
    }

    const initialStock = Number(body.initialStock ?? body.stockQuantity ?? body.stock ?? 0) || 0;
    const newProduct = await SanityStore.create('product', {
      ...body,
      ...stockFields({}, { delta: initialStock, branch: (await requestBranch(req)).branch }),
      costPrice: Number(body.costPrice) || 0,
      sellingPrice: Number(body.sellingPrice) || 0,
      mrp: body.mrp ?? body.sellingPrice ?? 0,
      gstPercent: Number(body.gstPercent) || 0,
      minStockAlert: Number(body.minStockAlert ?? 5),
      isActive: body.isActive ?? true,
      allowNegativeInventory: body.allowNegativeInventory === true,
      createdFrom: String(body.createdFrom || 'PRODUCT_FORM').toUpperCase(),
      createdBy: authGuard.id,
    });

    return NextResponse.json({ success: true, data: newProduct });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
