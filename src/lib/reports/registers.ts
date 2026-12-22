import { isOrder } from '@/lib/invoices/stage';
import { SanityStore } from '@/lib/sanity/db';
import { invoiceBalance } from '@/lib/billing';
import { EXPENSE_TYPES } from '@/lib/expenses';
import { powerSnapshotLines, powerSummary, primaryTest } from '@/lib/prescriptions/power';
import { TRANSFER_STATUS } from '@/lib/inventory/transfers';
import { isPendingChallan } from '@/lib/purchases/challan';
import { barcodeStatus } from '@/lib/products/barcode';
import { DateRange, invoiceDate, invoiceTotal, invoicesInRange, isRevenueBearing, loadInvoices } from '@/lib/reports';
import { loadPurchaseReturns, loadPurchases, loadSalesReturns, num, purchaseReturnValue, purchasesInRange, purchaseTaxable } from '@/lib/reports/ledgers';
import { belongsTo, everyBranch, loadBranches, type BranchOnly } from '@/lib/branches';
import { stockAt } from '@/lib/inventory/places';
import { tracksInventory } from '@/lib/products/product-type';
import { PURCHASE_ADJUSTMENTS } from '@/lib/purchases/totals';
import type { RegisterColumn, RegisterData, RegisterKey } from '@/lib/reports/register-types';

const col = (key: string, header: string, kind?: RegisterColumn['kind'], sum?: boolean): RegisterColumn => ({ key, header, kind, sum });
const within = (value: unknown, range: DateRange) => { const t = new Date(String(value || '')).getTime(); return t >= range.start.getTime() && t <= range.end.getTime(); };
const newestFirst = (rows: RegisterData['rows'], key = 'date') => rows.sort((a, b) => String(b[key] || '').localeCompare(String(a[key] || '')));

async function vendorNames(): Promise<(p: any) => string> {
  const names = new Map((await SanityStore.fetchAllCached<any>('vendor')).map((v) => [String(v.id), v.name]));
  return (p) => p.vendorName || names.get(String(p.vendorId || p.supplierId || '')) || '';
}

const sumQty = (items: any[]) => (items || []).reduce((s, i) => s + num(i.quantity), 0);
const taxColumns = [col('taxable', 'Taxable value', 'money', true), col('cgst', 'CGST', 'money', true), col('sgst', 'SGST', 'money', true), col('igst', 'IGST', 'money', true), col('gst', 'Total GST', 'money', true), col('total', 'Bill total', 'money', true)];
const taxOf = (d: any) => ({ cgst: num(d.cgst), sgst: num(d.sgst), igst: num(d.igst), gst: num(d.taxTotal ?? d.taxAmount) });

/** Opens the purchase list on this one bill. */
const purchaseLink = (p: any) => `/purchases?search=${encodeURIComponent(p.billNumber || p.challanNumber || p.purchaseOrderNumber || '')}`;

const brandOf = (p: any) => p?.brand || p?.attributes?.brand;

type Builder = (range: DateRange, only: BranchOnly) => Promise<RegisterData>;

const builders: Record<RegisterKey, Builder> = {
  purchases: async (range, only) => {
    const [all, vendor] = await Promise.all([loadPurchases(only), vendorNames()]);
    return {
      columns: [col('date', 'Date', 'date'), col('bill', 'Bill No'), col('challan', 'Challan No'), col('supplier', 'Supplier'), col('quantity', 'Qty', 'number', true), col('taxable', 'Taxable value', 'money', true), col('gst', 'GST', 'money', true), col('total', 'Bill total', 'money', true), col('status', 'Status')],
      rows: newestFirst(purchasesInRange(all, range).map((p) => ({
        id: p.id, href: purchaseLink(p), date: p.purchaseDate || p.createdAt, bill: p.billNumber || p.purchaseOrderNumber, challan: p.challanNumber, supplier: vendor(p),
        quantity: sumQty(p.items), taxable: purchaseTaxable(p), gst: num(p.taxTotal), total: num(p.netAmount ?? p.totalAmount), status: p.status || 'COMPLETED',
      }))),
    };
  },
  'purchase-items': async (range, only) => {
    const [all, vendor, products] = await Promise.all([loadPurchases(only), vendorNames(), SanityStore.fetchAllCached<any>('product')]);
    const byId = new Map(products.map((p) => [String(p.id), p]));
    return {
      columns: [col('date', 'Date', 'date'), col('bill', 'Bill No'), col('supplier', 'Supplier'), col('code', 'Product code'), col('product', 'Product'), col('quantity', 'Qty', 'number', true), col('cost', 'Unit cost', 'money'), col('gst', 'GST %', 'number'), col('total', 'Amount', 'money', true)],
      rows: newestFirst(purchasesInRange(all, range).flatMap((p) => (p.items || []).map((i: any, n: number) => ({
        id: `${p.id}-${n}`, href: purchaseLink(p), date: p.purchaseDate || p.createdAt, bill: p.billNumber || p.purchaseOrderNumber, supplier: vendor(p),
        code: byId.get(String(i.productId))?.sku, product: i.productName || byId.get(String(i.productId))?.name, quantity: num(i.quantity), cost: num(i.unitCost), gst: num(i.gstPercent), total: num(i.totalCost),
      })))),
    };
  },
  /** Discounts and costs on a whole purchase bill: those on the bill itself, and those added to it later. */
  'purchase-adjustments': async (range, only) => {
    const [all, vendor, users] = await Promise.all([loadPurchases(only), vendorNames(), SanityStore.fetchAllCached<any>('user')]);
    const staff = new Map(users.map((u) => [String(u.id), u.fullName || u.name || u.email]));
    return {
      columns: [col('date', 'Date', 'date'), col('bill', 'Bill No'), col('supplier', 'Supplier'), col('kind', 'What for'), col('amount', 'Amount', 'money', true), col('note', 'Remarks'), col('by', 'Added by'), col('total', 'Bill total now', 'money')],
      rows: newestFirst(all.flatMap((p) => {
        const bill = { href: purchaseLink(p), bill: p.billNumber || p.purchaseOrderNumber || p.challanNumber, supplier: vendor(p), total: num(p.netAmount ?? p.totalAmount) };
        const onBill = [['Discount on the bill', -num(p.additionalDiscount)], ['Other cost on the bill', num(p.otherCost)]] as const;
        return [
          ...onBill.filter(([, amount]) => amount).map(([kind, amount]) => ({ id: `${p.id}-${kind}`, ...bill, date: p.purchaseDate || p.createdAt, kind, amount, by: staff.get(String(p.createdBy)) })),
          ...((p.adjustments || []) as any[]).map((a, n) => ({ id: `${p.id}-${n}`, ...bill, date: a.recordedAt || p.createdAt, kind: PURCHASE_ADJUSTMENTS[a.type as keyof typeof PURCHASE_ADJUSTMENTS] || a.type, amount: num(a.amount), note: a.notes, by: staff.get(String(a.recordedBy)) })),
        ];
      }).filter((r) => within(r.date, range))),
    };
  },
  'gst-sales': async (range, only) => {
    const [all, broughtBack] = await Promise.all([loadInvoices(only), loadSalesReturns(range, only)]);
    return {
      columns: [col('date', 'Date', 'date'), col('bill', 'Invoice No'), col('party', 'Customer'), col('gstin', 'GSTIN'), ...taxColumns],
      rows: newestFirst([...invoicesInRange(all, range).map((i) => {
        const tax = num(i.taxTotal ?? i.taxAmount);
        const total = invoiceTotal(i);
        return { id: i.id, href: `/orders/${i.id}`, date: invoiceDate(i)?.toISOString(), bill: i.invoiceNumber, party: i.customerName || 'Walk-in Customer', gstin: i.customerGstin || i.gstin, taxable: Math.max(0, total - num(i.roundOff) - tax), ...taxOf(i), total };
      // Goods a customer brought back take their GST off again.
      }), ...broughtBack.map(({ ret, inv, date, value: v }) => ({
        id: ret.id, href: '/sales/returns', date: date.toISOString(), bill: `${ret.returnNumber} (return)`, party: ret.customerName || inv.customerName || 'Walk-in Customer', gstin: inv.customerGstin || inv.gstin,
        taxable: -v.taxable, cgst: -v.cgst, sgst: -v.sgst, igst: -v.igst, gst: -v.tax, total: -v.total,
      }))]),
    };
  },
  'gst-purchases': async (range, only) => {
    const [all, vendors, sentBack] = await Promise.all([loadPurchases(only), SanityStore.fetchAllCached<any>('vendor'), loadPurchaseReturns(range, only)]);
    const byId = new Map(vendors.map((v) => [String(v.id), v]));
    return {
      columns: [col('date', 'Date', 'date'), col('bill', 'Bill No'), col('party', 'Supplier'), col('gstin', 'GSTIN'), ...taxColumns],
      rows: newestFirst([...purchasesInRange(all, range).map((p) => {
        const v = byId.get(String(p.vendorId || p.supplierId || ''));
        return { id: p.id, href: purchaseLink(p), date: p.purchaseDate || p.createdAt, bill: p.billNumber || p.purchaseOrderNumber, party: p.vendorName || v?.name, gstin: v?.gstNumber || v?.gstin, taxable: purchaseTaxable(p), ...taxOf(p), total: num(p.netAmount ?? p.totalAmount) };
      // Goods sent back take their GST off again.
      }), ...sentBack.map((r) => {
        const v = byId.get(String(r.vendorId || ''));
        const value = purchaseReturnValue(r);
        return { id: r.id, href: '/purchases/returns', date: r.createdAt, bill: `${r.returnNumber} (return)`, party: r.vendorName || v?.name, gstin: v?.gstNumber || v?.gstin, taxable: -value.taxable, cgst: -num(r.cgst), sgst: -num(r.sgst), igst: -num(r.igst), gst: -value.tax, total: -value.total };
      })]),
    };
  },
  transfers: async (range, only) => ({
    columns: [col('date', 'Date', 'datetime'), col('number', 'Transfer No'), col('bill', 'Bill No'), col('from', 'From'), col('to', 'To'), col('quantity', 'Qty', 'number', true), col('taxable', 'Taxable value', 'money', true), col('gst', 'GST', 'money', true), col('total', 'Bill total', 'money', true), col('status', 'Status'), col('by', 'Sent by'), col('comment', 'Comment')],
    rows: newestFirst((await SanityStore.fetchAllCached<any>('stockTransfer')).filter((t) => within(t.createdAt, range) && (only({ branchId: t.fromBranchId }) || only({ branchId: t.toBranchId }))).map((t) => ({
      id: t.id, href: `/inventory/transfers?tab=history&search=${encodeURIComponent(t.transferNumber)}`, date: t.createdAt, number: t.transferNumber, bill: t.billNumber, from: t.fromBranchName, to: t.toBranchName,
      quantity: sumQty(t.items), taxable: num(t.taxableTotal), gst: num(t.taxTotal), total: num(t.totalAmount), status: TRANSFER_STATUS[t.status as keyof typeof TRANSFER_STATUS] || t.status, by: t.createdByName, comment: t.comment,
    }))),
  }),
  expenses: async (range, only) => ({
    columns: [col('date', 'Date', 'date'), col('voucher', 'Voucher No'), col('type', 'Type'), col('purpose', 'Purpose'), col('supplier', 'Supplier'), col('amount', 'Amount', 'money', true), col('gst', 'GST', 'money', true), col('total', 'Total', 'money', true), col('method', 'Paid by'), col('status', 'Status')],
    rows: newestFirst((await SanityStore.fetchAllCached<any>('expense', '!defined(cancelledAt)')).filter(only).filter((e) => within(e.expenseDate, range)).map((e) => ({
      id: e.id, href: `/expenses?search=${encodeURIComponent(e.voucherNumber)}`, date: e.expenseDate, voucher: e.voucherNumber, type: EXPENSE_TYPES[e.type as keyof typeof EXPENSE_TYPES] || e.type, purpose: e.purpose,
      supplier: e.vendorName, amount: num(e.amount), gst: num(e.taxAmount), total: num(e.totalAmount), method: e.status === 'PAID' ? e.method : '', status: e.status === 'PAID' ? 'Paid' : 'Pending',
    }))),
  }),
  'eye-tests': async (range, only) => ({
    columns: [col('date', 'Date', 'datetime'), col('rx', 'Rx No'), col('customer', 'Customer'), col('mobile', 'Mobile'), col('patient', 'Patient'), col('right', 'Right eye'), col('left', 'Left eye'), col('type', 'Type'), col('doctor', 'Tested by')],
    rows: newestFirst((await SanityStore.fetchAllCached<any>('prescription', 'countInRecords != false')).filter(only).filter((r) => within(r.prescriptionDate || r.createdAt, range)).map((r) => {
      const t = primaryTest(r.tests);
      return {
        id: r.id, href: `/prescriptions/${r.id}`, date: r.prescriptionDate || r.createdAt, rx: r.prescriptionNumber, customer: r.customerName, mobile: r.customerPhone || r.patientMobile,
        patient: r.isForFamilyMember ? r.patientName : 'Self', right: powerSummary(t?.rightEyeDv), left: powerSummary(t?.leftEyeDv), type: r.prescriptionType === 'CONTACT_LENS' ? 'Contact lens' : 'Eyewear', doctor: r.doctorName,
      };
    })),
  }),
  'order-forms': async (range, only) => {
    const [jobs, vendor] = await Promise.all([SanityStore.fetchAllCached<any>('labJob'), vendorNames()]);
    return {
      columns: [col('date', 'Date', 'date'), col('job', 'Job No'), col('bill', 'Invoice No'), col('customer', 'Customer'), col('mobile', 'Mobile'), col('product', 'Lens'), col('power', 'Power'), col('quantity', 'Qty', 'number', true), col('lab', 'Lab'), col('expected', 'Expected', 'date'), col('status', 'Status')],
      rows: newestFirst(jobs.filter(only).filter((j) => within(j.createdAt, range)).map((j) => ({
        id: j.id, href: j.invoiceId ? `/orders/${j.invoiceId}/order-form` : `/lab-jobs/${j.id}`, date: j.createdAt, job: j.jobTicketNumber, bill: j.invoiceNumber, customer: j.customerName, mobile: j.customerPhone,
        product: j.productName, power: powerSnapshotLines(j.rxPower).join(' | '), quantity: num(j.quantity), lab: vendor(j), expected: j.expectedDate || j.expectedDeliveryDate, status: String(j.status || 'PENDING').replace(/_/g, ' '),
      }))),
    };
  },
  /** Every time the prescription of a sold lens was changed, with the power before and after. */
  'rx-changes': async (range, only) => {
    const changed = 'defined(prescriptionHistory) && count(prescriptionHistory) > 0';
    const [invoices, loose] = await Promise.all([SanityStore.fetchAllCached<any>('invoice', changed), SanityStore.fetchAllCached<any>('labJob', `${changed} && !defined(invoiceId)`)]);
    const side = (s: any) => ({ rx: s?.prescriptionNumber, power: powerSnapshotLines(s?.power).join(' | ') });
    return {
      columns: [col('date', 'Changed on', 'datetime'), col('bill', 'Invoice No'), col('job', 'Job No'), col('customer', 'Customer'), col('mobile', 'Mobile'), col('product', 'Lens'), col('oldRx', 'Old Rx'), col('oldPower', 'Old power'), col('newRx', 'New Rx'), col('newPower', 'New power'), col('by', 'Changed by')],
      rows: newestFirst([...invoices, ...loose].filter(only).flatMap((d) => (d.prescriptionHistory as any[]).filter((c) => within(c.changedAt, range)).map((c, n) => ({
        id: `${d.id}-${n}`, href: d.jobTicketNumber ? '/lab-jobs' : `/orders/${d.id}`,
        date: c.changedAt, bill: d.invoiceNumber, job: c.jobTicketNumber, customer: d.customerName || 'Walk-in Customer', mobile: d.customerPhone, product: c.productName,
        oldRx: side(c.from).rx, oldPower: side(c.from).power, newRx: side(c.to).rx, newPower: side(c.to).power, by: c.changedByName,
      })))),
    };
  },
  'pending-orders': async (_range, only) => ({
    columns: [col('date', 'Date', 'date'), col('bill', 'Order No'), col('customer', 'Customer'), col('mobile', 'Mobile'), col('total', 'Total', 'money', true), col('paid', 'Paid', 'money', true), col('balance', 'Balance', 'money', true), col('delivery', 'Delivery date', 'date'), col('status', 'Delivery status')],
    rows: newestFirst((await pendingOrders(only)).map((i) => ({
      id: i.id, href: `/orders/${i.id}`, date: i.invoiceDate || i.createdAt, bill: i.invoiceNumber, customer: i.customerName || 'Walk-in Customer', mobile: i.customerPhone,
      total: invoiceTotal(i), paid: num(i.paidAmount), balance: i.balance, delivery: i.deliveryDate, status: String(i.deliveryStatus || 'PENDING').replace(/_/g, ' '),
    }))),
  }),
  /** Stock below zero means goods were sold that no purchase has brought in yet; the newest sales are the ones still short. */
  'sold-before-bought': async (_range, only) => {
    const [products, invoices, branches, returns] = await Promise.all([SanityStore.fetchAllCached<any>('product'), loadInvoices(), loadBranches(), SanityStore.fetchAllCached<any>('salesReturn')]);
    const broughtBack = (invoiceId: string, productId: string) => returns.filter((r) => String(r.invoiceId) === invoiceId).flatMap((r) => r.items || []).filter((l: any) => String(l.productId) === productId).reduce((s: number, l: any) => s + num(l.quantity), 0);
    const places = branches.length ? branches.filter((b) => only({ branchId: b.id })) : [null];
    const sales = invoices.filter(isRevenueBearing).filter((i) => !['CANCELLED', 'REFUNDED'].includes(String(i.status || '').toUpperCase()))
      .sort((a, b) => String(b.invoiceDate || b.createdAt).localeCompare(String(a.invoiceDate || a.createdAt)));
    const rows: RegisterData['rows'] = [];
    for (const p of products.filter(tracksInventory)) {
      for (const branch of places) {
        let short = -stockAt(p, { branch, all: branches });
        if (short <= 0) continue;
        const item = { code: p.sku, product: p.name, brand: brandOf(p), type: String(p.productType || '').replace(/_/g, ' ').toLowerCase(), branch: branch?.name };
        for (const i of sales.filter(belongsTo(branches, branch?.id))) {
          const sold = ((i.items || []) as any[]).filter((l) => String(l.productId) === String(p.id)).reduce((s, l) => s + (num(l.quantity) - broughtBack(String(i.id), String(p.id))) * (num(l.unitFactor) || 1), 0);
          const quantity = Math.min(short, sold);
          if (quantity <= 0) continue;
          rows.push({ id: `${i.id}-${p.id}`, href: `/orders/${i.id}`, date: i.invoiceDate || i.createdAt, bill: i.invoiceNumber, customer: i.customerName || 'Walk-in Customer', mobile: i.customerPhone, ...item, quantity });
          short -= quantity;
          if (short <= 0) break;
        }
        // Below zero for another reason, such as a stock correction.
        if (short > 0) rows.push({ id: `${p.id}-${branch?.id || ''}`, href: `/products/${p.id}`, bill: 'No bill found', ...item, quantity: short });
      }
    }
    return {
      columns: [col('date', 'Sold on', 'date'), col('bill', 'Order / Bill No'), col('customer', 'Customer'), col('mobile', 'Mobile'), col('code', 'Product code'), col('product', 'Product'), col('brand', 'Brand'), col('type', 'Type'), ...(branches.length > 1 ? [col('branch', 'Branch')] : []), col('quantity', 'Still to buy', 'number', true)],
      rows: newestFirst(rows),
    };
  },
  /** Bill lines whose cost was not known at the sale and is still missing on the product, so their profit is wrong. */
  'sold-without-cost': async (range, only) => {
    const [products, invoices] = await Promise.all([SanityStore.fetchAllCached<any>('product'), loadInvoices(only)]);
    const byId = new Map(products.map((p) => [String(p.id), p]));
    return {
      columns: [col('date', 'Sold on', 'date'), col('bill', 'Invoice No'), col('customer', 'Customer'), col('code', 'Product code'), col('product', 'Product'), col('brand', 'Brand'), col('quantity', 'Qty', 'number', true), col('total', 'Sold for', 'money', true)],
      rows: newestFirst(invoicesInRange(invoices, range).flatMap((i) => ((i.items || []) as any[]).map((l, n) => ({ l, n, p: byId.get(String(l.productId)) })).filter(({ l, p }) => p && !num(p.costPrice) && !num(l.costPrice)).map(({ l, n, p }) => ({
        id: `${i.id}-${n}`, href: `/products/${p.id}/edit`, date: invoiceDate(i)?.toISOString(), bill: i.invoiceNumber, customer: i.customerName || 'Walk-in Customer', code: p.sku, product: p.name, brand: brandOf(p), quantity: num(l.quantity), total: num(l.total),
      })))),
    };
  },
  challans: async (_range, only) => {
    const [all, vendor] = await Promise.all([loadPurchases(only), vendorNames()]);
    return {
      columns: [col('date', 'Date', 'date'), col('challan', 'Challan No'), col('supplier', 'Supplier'), col('quantity', 'Qty', 'number', true), col('total', 'Value', 'money', true), col('items', 'Items')],
      rows: newestFirst(all.filter(isPendingChallan).map((p) => ({
        id: p.id, href: purchaseLink(p), date: p.purchaseDate || p.createdAt, challan: p.challanNumber, supplier: vendor(p), quantity: sumQty(p.items), total: num(p.netAmount ?? p.totalAmount), items: (p.items || []).map((i: any) => i.productName).join(', '),
      }))),
    };
  },
  barcodes: async () => {
    const LABELS = { PENDING_PRINT: 'To print', PRINTED: 'Printed', CONFIRMED: 'Confirmed' } as const;
    return {
      columns: [col('barcode', 'Barcode'), col('code', 'Product code'), col('product', 'Product'), col('brand', 'Brand'), col('price', 'Price', 'money'), col('stock', 'Stock', 'number', true), col('status', 'Status'), col('printed', 'Printed on', 'date'), col('confirmed', 'Confirmed on', 'date'), col('previous', 'Old barcode')],
      rows: (await SanityStore.fetchAllCached<any>('product', 'defined(barcode) && barcode != ""')).map((p) => ({
        id: p.id, href: `/products/${p.id}`, barcode: p.barcode, code: p.sku, product: p.name, brand: p.brand || p.attributes?.brand, price: num(p.sellingPrice ?? p.price), stock: num(p.stockQuantity ?? p.stock),
        status: LABELS[barcodeStatus(p)], printed: p.barcodePrintedAt, confirmed: p.barcodeConfirmedAt, previous: p.previousBarcode,
      })),
    };
  },
  products: async () => {
    const [products, categories] = await Promise.all([SanityStore.fetchAllCached<any>('product'), SanityStore.fetchAllCached<any>('category')]);
    const names = new Map(categories.map((c) => [String(c.id).replace(/^category\./, ''), c.name]));
    return {
      columns: [col('code', 'Product code'), col('barcode', 'Barcode'), col('name', 'Product'), col('category', 'Category'), col('brand', 'Brand'), col('cost', 'Purchase price', 'money'), col('price', 'Selling price', 'money'), col('mrp', 'MRP', 'money'), col('stock', 'Stock', 'number', true), col('state', 'Status')],
      rows: products.map((p) => ({
        id: p.id, href: `/products/${p.id}`, code: p.sku, barcode: p.barcode, name: p.name, category: names.get(String(p.categoryId || '').replace(/^category\./, '')), brand: p.brand || p.attributes?.brand,
        cost: num(p.costPrice), price: num(p.sellingPrice ?? p.price), mrp: num(p.mrp), stock: num(p.stockQuantity ?? p.stock), state: p.isActive === false ? 'Inactive' : 'Active',
      })).sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), undefined, { numeric: true })),
    };
  },
  logins: async (range) => ({
    columns: [col('date', 'Date', 'datetime'), col('name', 'User'), col('email', 'Email'), col('result', 'Result'), col('ip', 'IP address'), col('device', 'Device')],
    rows: newestFirst((await SanityStore.fetchAllCached<any>('auditLog', 'module == "AUTH"')).filter((l) => within(l.timestamp, range)).map((l) => ({
      id: l.id, date: l.timestamp, name: l.user?.fullName, email: l.user?.email, result: l.result === 'SUCCESS' ? 'Signed in' : l.details || 'Failed', ip: l.ipAddress, device: l.device,
    }))),
  }),
};

/** Bills still owed money, or with lab or delivery work not handed over; same rule as the Pending Orders page. */
export async function pendingOrders(only: BranchOnly = everyBranch): Promise<any[]> {
  const bills = (await SanityStore.fetchAllCached<any>('invoice')).filter((i) => !['VOID', 'CANCELLED', 'REFUNDED', 'DRAFT'].includes(String(i.status ?? '')));
  return bills.filter(only)
    .map((i) => ({ ...i, balance: Math.max(0, invoiceBalance({ grandTotal: invoiceTotal(i), paidAmount: num(i.paidAmount ?? i.amountPaid), returnedAmount: num(i.returnedAmount), refundedAmount: num(i.refundedAmount) })) }))
    .filter((i) => isOrder(i) || i.balance > 0 || ((i.deliveryStatus || 'PENDING') !== 'DELIVERED' && ((i.labJobIds || []).length > 0 || i.deliveryDate)));
}

export const buildRegister = (key: RegisterKey, range: DateRange, only: BranchOnly = everyBranch) => builders[key](range, only);
