import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { isOrder } from '@/lib/invoices/stage';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { nextDocumentNumber } from '@/lib/sanity/documentNumber';
import { returnTotal, validateReturnLines, ReturnLineInput } from '@/lib/returns/lines';
import { loadSalesReturnable, returnsEverything } from '@/lib/returns/sales';
import { branchTag, requestBranch } from '@/lib/branches';
import { linePieces, movementDoc, powerChange, stockPatch } from '@/lib/inventory/stock';
import { takePowers, type PowerQty } from '@/lib/inventory/powers';
import { findUnits, moveUnit } from '@/lib/inventory/units';
import { billPoints, loyaltyRules, returnPoints } from '@/lib/offers/loyalty';
import { deriveInvoiceStatus, invoiceBalance, roundMoney } from '@/lib/billing';

const CREATED = 'coalesce(createdAt, _createdAt)';

/**
 * GET /api/sales-returns — the sales return history.
 * Filters: invoiceId, search (return no, invoice no, customer name or mobile),
 * dateFrom/dateTo (return date). With page or limit the result is one page
 * plus meta; without them every matching return is returned (order page, reports).
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const get = (k: string) => (searchParams.get(k) || '').trim();
    const invoiceId = get('invoiceId');
    const search = get('search');
    const dateFrom = get('dateFrom');
    const dateTo = get('dateTo');
    const paged = searchParams.has('page') || searchParams.has('limit');
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit')) || 20));

    const filters: string[] = [];
    const params: Record<string, any> = {};
    if (invoiceId) { filters.push('invoiceId == $invoiceId'); params.invoiceId = invoiceId; }
    if (search) {
      search.split(/\s+/).filter(Boolean).slice(0, 5).forEach((word, i) => {
        params[`w${i}`] = `*${word}*`;
        filters.push(`(returnNumber match $w${i} || invoiceNumber match $w${i} || customerName match $w${i} || customerPhone match $w${i} || returnNumber == $raw || invoiceNumber == $raw)`);
      });
      params.raw = search;
    }
    if (dateFrom) { filters.push(`${CREATED} >= $dateFrom`); params.dateFrom = dateFrom; }
    if (dateTo) { filters.push(`${CREATED} <= $dateTo`); params.dateTo = dateTo.length === 10 ? `${dateTo}T23:59:59.999Z` : dateTo; }
    const filter = filters.join(' && ');

    if (!paged) {
      const returns = await SanityStore.fetchAll('salesReturn', filter, params);
      return NextResponse.json({ success: true, data: returns });
    }
    const { data, total } = await SanityStore.fetchPaged('salesReturn', filter, params, `order(${CREATED} desc)`, `[${(page - 1) * limit}...${page * limit}]`);
    return NextResponse.json({ success: true, data, meta: { totalRecords: total, totalPages: Math.max(1, Math.ceil(total / limit)), currentPage: page, pageSize: limit } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Records a sales return against an invoice: validates quantities against
 * what was sold (less earlier returns), restores stock for tracked items,
 * and stamps the invoice with the returned amount.
 *
 * Lines are valued at what the customer paid for them (after line discount,
 * GST included). When the return takes back the last of the bill's items the
 * value is whatever is left of the grand total, so invoice-level discounts,
 * coupons and round-off net out exactly; a partial return never adjusts them.
 */
export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN', 'CASHIER']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const invoiceId = String(body.invoiceId || '');
    if (!invoiceId) return NextResponse.json({ success: false, message: 'Invoice is required' }, { status: 400 });

    const invoice: any = await SanityStore.fetchOne('invoice', invoiceId);
    if (!invoice) return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    if (isOrder(invoice)) return NextResponse.json({ success: false, message: 'This order is not billed yet. Change its items or cancel it instead of returning goods.' }, { status: 409 });
    if (invoice.status === 'VOID') return NextResponse.json({ success: false, message: 'This invoice is void' }, { status: 409 });

    const { lines: returnable, priorValue, grandTotal } = await loadSalesReturnable(invoice);
    const byProduct = new Map(returnable.map((l) => [l.productId, l]));

    const requested: ReturnLineInput[] = (Array.isArray(body.items) ? body.items : []).map((it: any) => {
      const src = byProduct.get(String(it.productId));
      return {
        productId: String(it.productId || ''),
        productName: src?.productName || it.productName,
        quantity: Math.floor(Number(it.quantity) || 0),
        unitValue: src ? src.unitValue : Math.max(0, Math.round(Number(it.unitValue ?? it.unitPrice) || 0)),
      };
    });
    const problem = validateReturnLines(requested, returnable);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });

    const remainingValue = Math.max(0, grandTotal - priorValue);
    const everything = returnsEverything(returnable, requested);
    const returnValue = everything ? remainingValue : Math.min(returnTotal(requested), remainingValue);
    const paidAmount = Number(invoice.paidAmount ?? invoice.amountPaid ?? 0);
    const priorRefunded = Number(invoice.refundedAmount) || 0;
    const balanceDue = invoiceBalance({ grandTotal, paidAmount, returnedAmount: priorValue, refundedAmount: priorRefunded });
    const adjustedAmount = Math.min(balanceDue, returnValue);
    const refundAmount = returnValue - adjustedAmount;
    const returnNumber = await nextDocumentNumber('return', 'RET', 1000);
    const now = new Date().toISOString();

    const [products, customer, at, soldUnits, earlier, settings] = await Promise.all([
      SanityStore.fetchMany('product', requested.map((r) => r.productId)),
      invoice.customerId ? SanityStore.fetchOne('customer', String(invoice.customerId)) : Promise.resolve(null),
      requestBranch(req),
      findUnits('invoiceId == $id && status == "SOLD"', { id: String(invoice.id) }),
      SanityStore.fetchAll<any>('salesReturn', 'invoiceId == $id', { id: invoice.id }),
      SanityStore.fetchAll<any>('settings'),
    ]);
    const bill = billPoints(invoice, settings[0]?.loyaltyBalances);
    const points = customer
      ? returnPoints(bill, { total: grandTotal, before: priorValue, after: priorValue + returnValue, everything }, loyaltyRules(settings[0]).takeBackOnReturn)
      : { takenBack: 0, givenBack: 0 };
    const lineOf = (productId: string) => (invoice.items || []).find((l: any) => String(l.productId) === productId);
    // Powers sold on the line that earlier returns have not brought back yet.
    const powersLeft = (productId: string): PowerQty | undefined => {
      let left: PowerQty | undefined = lineOf(productId)?.powers;
      for (const r of earlier) for (const i of r.items || []) if (String(i.productId) === productId && i.powers) left = powerChange(i.powers, left);
      return left;
    };
    const backAs = new Map(requested.map((r) => {
      const pieces = linePieces({ quantity: r.quantity, unitFactor: lineOf(r.productId)?.unitFactor });
      return [r.productId, { pieces, powers: takePowers(powersLeft(r.productId), pieces) }];
    }));
    const productById = new Map<string, any>();
    for (const p of products) { productById.set(String(p.id), p); productById.set(String(p._id), p); }

    const returnDoc = SanityStore.newDoc('salesReturn', {
      returnNumber,
      ...branchTag(at.branch),
      status: 'APPROVED',
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerId: invoice.customerId || null,
      customerName: invoice.customerName || null,
      customerPhone: invoice.customerPhone || null,
      invoiceDate: invoice.invoiceDate || invoice.createdAt || null,
      items: requested.map((r) => ({ ...r, amount: r.unitValue * r.quantity, powers: backAs.get(r.productId)?.powers })),
      reason: String(body.reason || 'OTHER'),
      refundMethod: String(body.refundMethod || 'CASH'),
      returnValue,
      adjustedAmount,
      refundAmount,
      loyaltyPointsTakenBack: points.takenBack || undefined,
      loyaltyPointsGivenBack: points.givenBack || undefined,
      notes: String(body.notes || ''),
      createdBy: authGuard.id,
      createdAt: now,
    });

    // One atomic write: the return, restored stock and its movements, the invoice, the customer balance, the refund.
    const tx = SanityStore.transaction().create(returnDoc);

    for (const item of requested) {
      const product = productById.get(item.productId);
      if (!product) continue;
      if (product.trackInventory === false || product.isLabOrderItem === true) continue;
      const { pieces, powers } = backAs.get(item.productId)!;
      const move = { delta: pieces, branch: at.branch, powers };
      tx.patch(product._id || product.id, (p: any) => stockPatch(p, product, move));
      tx.create(movementDoc(product, move, { type: 'RETURN', referenceType: 'RETURN', referenceId: returnNumber, notes: `Sales return ${returnNumber} against ${invoice.invoiceNumber || invoice.id}`, userId: authGuard.id }));
      for (const unit of soldUnits.filter((u) => u.productId === product.id).slice(-pieces)) {
        moveUnit(tx, unit, 'AVAILABLE', `Returned by customer, ${returnNumber}`, authGuard.id, { invoiceId: null, invoiceNumber: null, ...branchTag(at.branch) });
      }
    }

    const returnedAmount = priorValue + returnValue;
    const refundedAmount = priorRefunded + refundAmount;
    const balanceAmount = invoiceBalance({ grandTotal, paidAmount, returnedAmount, refundedAmount });
    const derived = deriveInvoiceStatus(grandTotal - returnedAmount, paidAmount - refundedAmount);
    const invoicePatch: Record<string, any> = {
      returnedAmount,
      refundedAmount,
      balanceAmount,
      paymentStatus: derived === 'PENDING' ? 'UNPAID' : derived,
      lastReturnAt: now,
      hasReturns: true,
      ...(bill.recorded && points.takenBack ? { loyaltyPointsEarned: Math.max(0, (Number(invoice.loyaltyPointsEarned) || 0) - points.takenBack) } : {}),
      updatedAt: now,
    };
    // Bills created by the payments flow keep their payment state in `status`.
    if (['PENDING', 'PARTIAL', 'PAID'].includes(String(invoice.status))) invoicePatch.status = derived;
    tx.patch(invoice._id || invoice.id, { set: invoicePatch });

    if (customer) {
      tx.patch(customer._id || customer.id, { set: {
        ...(adjustedAmount > 0 && { balance: roundMoney(Math.max(0, (Number(customer.balance) || 0) - adjustedAmount)) }),
        totalPurchases: roundMoney(Math.max(0, (Number(customer.totalPurchases) || 0) - returnValue)),
        loyaltyPoints: Math.max(0, (Number(customer.loyaltyPoints) || 0) - points.takenBack + points.givenBack),
        updatedAt: now,
      } });
    }
    if (refundAmount > 0) {
      tx.create(SanityStore.newDoc('payment', {
        direction: 'OUTFLOW',
        ...branchTag(at.branch),
        sourceType: 'SALES_RETURN',
        sourceId: invoice.id,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        customerId: invoice.customerId,
        amount: -refundAmount,
        method: String(body.refundMethod || 'CASH'),
        referenceNumber: returnNumber,
        notes: `Refund for sales return ${returnNumber}`,
        status: 'COMPLETED',
        recordedAt: now,
        recordedBy: authGuard.id,
      }));
    }
    await tx.commit();
    const newReturn = { ...returnDoc, id: returnDoc._id };

    return NextResponse.json({ success: true, data: newReturn });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
