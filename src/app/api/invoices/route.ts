import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { branchFilter, reportBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';

const PAID = 'coalesce(paidAmount, amountPaid, 0)';
const GRAND = 'coalesce(grandTotal, finalAmount, totalAmount, 0)';
const BALANCE = `coalesce(balanceAmount, select(${GRAND} - ${PAID} > 0 => ${GRAND} - ${PAID}, 0))`;
const NOT_STATUS = (list: string[]) => `(!defined(status) || !(status in [${list.map((s) => `"${s}"`).join(', ')}]))`;
const CREATED = 'coalesce(createdAt, _createdAt)';

const DATE_FIELDS: Record<string, string> = {
  created: CREATED,
  order: CREATED,
  invoice: `coalesce(invoiceDate, ${CREATED})`,
  delivery: 'deliveryDate',
};

const SORTS: Record<string, string> = {
  date: CREATED,
  invoice: 'invoiceNumber',
  customer: 'lower(coalesce(customerName, "~"))', // "~" sorts nameless bills last
  amount: GRAND,
  updated: 'coalesce(updatedAt, _updatedAt)',
  delivery: 'deliveryDate',
};

/** Sort expression for a field and direction; bills without a delivery date always sort last. */
function sortExpr(sortBy: string, dir: 'asc' | 'desc'): string {
  if (sortBy === 'delivery') return dir === 'desc' ? 'coalesce(deliveryDate, "")' : 'coalesce(deliveryDate, "~")';
  return SORTS[sortBy] || CREATED;
}

/** Payment status as a GROQ condition: the stored value when present, else derived from the amounts (older bills). */
function paymentStatusFilter(target: string): string | null {
  const derivable = `!defined(paymentStatus) && ${NOT_STATUS(['VOID', 'DRAFT'])}`;
  if (target === 'PAID') return `((defined(paymentStatus) && paymentStatus == "PAID") || (${derivable} && ${BALANCE} <= 0))`;
  if (target === 'PARTIAL') return `((defined(paymentStatus) && paymentStatus == "PARTIAL") || (${derivable} && ${BALANCE} > 0 && ${PAID} > 0))`;
  if (target === 'UNPAID' || target === 'PENDING') return `((defined(paymentStatus) && paymentStatus in ["UNPAID", "PENDING"]) || (${derivable} && ${BALANCE} > 0 && ${PAID} <= 0))`;
  return null;
}

/**
 * GET /api/invoices — the sales history. Filtering, sorting and paging run in
 * GROQ so one page costs one query however many bills exist.
 *
 * Filters: search (invoice no, customer, mobile), status, paymentStatus,
 * deliveryStatus, pending=1 (owed or undelivered), settled=1 (fully paid),
 * dateField (order|invoice|delivery) + dateFrom/dateTo, salespersonId
 * (salesperson, else the billing user), productType, product (name or SKU),
 * sortBy (date|invoice|customer|amount|updated|delivery), sortDirection.
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const get = (k: string) => (searchParams.get(k) || '').trim();
    const search = get('search');
    const status = get('status');
    const paymentStatus = get('paymentStatus').toUpperCase();
    const deliveryStatus = get('deliveryStatus').toUpperCase();
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(1000, Math.max(1, Number(searchParams.get('limit')) || 10));
    const sortBy = get('sortBy') || 'date';
    const sortDirection = get('sortDirection') === 'asc' ? 'asc' : 'desc';
    const flag = (k: string) => ['1', 'true'].includes(get(k));

    const filters: string[] = [];
    const params: Record<string, any> = {};

    if (status && status !== 'all') { filters.push('status == $status'); params.status = status; }
    if (paymentStatus && paymentStatus !== 'ALL') { const f = paymentStatusFilter(paymentStatus); if (f) filters.push(f); }
    if (deliveryStatus && deliveryStatus !== 'ALL') { filters.push('coalesce(deliveryStatus, "PENDING") == $deliveryStatus'); params.deliveryStatus = deliveryStatus; }
    // "Pending orders": money still owed, or lab/delivery work (a lab job or a
    // promised delivery date) not yet handed over. Plain paid counter sales
    // are not pending even though they never get a delivery status.
    if (flag('pending')) {
      filters.push(`${NOT_STATUS(['VOID', 'CANCELLED', 'REFUNDED', 'DRAFT'])} && (saleStage == "ORDER" || ${BALANCE} > 0 || (coalesce(deliveryStatus, "PENDING") != "DELIVERED" && (count(coalesce(labJobIds, [])) > 0 || defined(deliveryDate))))`);
    }
    // "Invoices": settled bills, nothing owed.
    if (flag('settled')) filters.push(`${NOT_STATUS(['VOID', 'CANCELLED', 'DRAFT'])} && saleStage != "ORDER" && ${BALANCE} <= 0`);

    const dateExpr = DATE_FIELDS[get('dateField')] || CREATED;
    if (get('dateFrom')) { filters.push(`${dateExpr} >= $dateFrom`); params.dateFrom = get('dateFrom'); }
    if (get('dateTo')) { filters.push(`${dateExpr} <= $dateTo`); params.dateTo = `${get('dateTo')}T23:59:59.999Z`; }

    if (get('salespersonId')) {
      filters.push('(salespersonId == $staff || (!defined(salespersonId) && createdBy == $staff))');
      params.staff = get('salespersonId');
    }

    if (get('productType') && get('productType') !== 'all') {
      const ids: string[] = await SanityStore.fetchAll<any>('product', 'upper(productType) == $pt', { pt: get('productType').toUpperCase() })
        .then((docs) => docs.flatMap((d: any) => [String(d._id), String(d.id)]));
      filters.push('count(items[productId in $productIds]) > 0');
      params.productIds = Array.from(new Set(ids));
    }
    if (get('product')) {
      const q = get('product');
      const ids: string[] = await SanityStore.fetchAll<any>('product', '(sku == $q || barcode == $q || name match $qLike)', { q, qLike: `*${q}*` })
        .then((docs) => docs.flatMap((d: any) => [String(d._id), String(d.id)]));
      filters.push('(count(items[productId in $matchIds]) > 0 || count(items[name match $qLike]) > 0)');
      params.matchIds = Array.from(new Set(ids));
      params.qLike = `*${q}*`;
    }

    if (search) {
      // Every word must appear in the invoice number, customer name, mobile or
      // the name of the patient a lens was made for.
      search.split(/\s+/).filter(Boolean).slice(0, 5).forEach((word, i) => {
        filters.push(`(invoiceNumber match $w${i} || orderNumber match $w${i} || customerName match $w${i} || customerPhone match $w${i} || count(items[rxPower.patientName match $w${i}]) > 0 || invoiceNumber == $raw)`);
        params[`w${i}`] = `*${word}*`;
      });
      params.raw = search;
    }

    const ofBranch = branchFilter(await reportBranch(req));
    if (ofBranch.filter) { filters.push(ofBranch.filter); Object.assign(params, ofBranch.params); }

    const orderClause = `order(${sortExpr(sortBy, sortDirection)} ${sortDirection})`;
    const start = (page - 1) * limit;
    const { data: rows, total: totalRecords } = await SanityStore.fetchPaged<any>('invoice', filters.join(' && '), params, orderClause, `[${start}...${start + limit}]`);

    // Names for the salesperson / billed-by column and item counts for bills
    // that kept their lines in separate documents.
    const staffIds = rows.flatMap((inv: any) => [inv.salespersonId, inv.createdBy]).filter(Boolean);
    const needCounts = rows.filter((inv: any) => !(Array.isArray(inv.items) && inv.items.length) && !(Array.isArray(inv.lines) && inv.lines.length) && !inv.itemCount);
    const [users, legacyItems] = await Promise.all([
      staffIds.length ? SanityStore.fetchMany<any>('user', staffIds) : Promise.resolve([]),
      needCounts.length
        // Older bills kept their lines as invoiceItem documents whose invoiceId
        // may be the bare id, "invoice.<id>", or a number.
        ? SanityStore.fetchAll<any>('invoiceItem', '(string(invoiceId) in $ids)', {
            ids: Array.from(new Set(needCounts.flatMap((inv: any) => {
              const raw = String(inv.id); const bare = raw.replace(/^invoice\./, '');
              return [raw, bare, `invoice.${bare}`];
            }))),
          })
        : Promise.resolve([]),
    ]);
    const userName = new Map<string, string>();
    for (const u of users) { const name = u.fullName || u.name || u.email; userName.set(String(u.id), name); userName.set(String(u._id), name); }
    const countByInv = new Map<string, number>();
    for (const item of legacyItems) {
      const key = String(item?.invoiceId ?? '').replace(/^invoice\./, '');
      countByInv.set(key, (countByInv.get(key) || 0) + 1);
    }

    const data = rows.map((inv: any) => {
      const grandTotal = Number(inv.grandTotal ?? inv.finalAmount ?? inv.totalAmount ?? 0);
      // Older invoices store the paid amount as `amountPaid`.
      const paidAmount = Number(inv.paidAmount ?? inv.amountPaid ?? 0);
      const balanceAmount = inv.balanceAmount !== undefined ? Number(inv.balanceAmount) : Math.max(0, grandTotal - paidAmount);
      const derivedPaymentStatus =
        inv.paymentStatus ||
        (inv.status === 'VOID' || inv.status === 'DRAFT' ? inv.status : balanceAmount <= 0 ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID');
      const itemCount =
        inv.itemCount ??
        (Array.isArray(inv.items) && inv.items.length > 0 ? inv.items.length
          : Array.isArray(inv.lines) && inv.lines.length > 0 ? inv.lines.length
          : countByInv.get(String(inv.id).replace(/^invoice\./, '')) || 0);
      return {
        ...inv,
        grandTotal,
        paidAmount,
        balanceAmount,
        paymentStatus: derivedPaymentStatus,
        itemCount,
        discountAmount: Number(inv.discountAmount ?? inv.discountTotal ?? 0),
        salespersonName: inv.salespersonId ? userName.get(String(inv.salespersonId)) ?? null : null,
        createdByName: inv.createdBy ? userName.get(String(inv.createdBy)) ?? null : null,
      };
    });

    const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
    return NextResponse.json({ success: true, data, meta: { totalRecords, totalPages, currentPage: page, pageSize: limit } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const draftSchema = z.object({
      customerId: z.union([z.string(), z.number()]).transform((v) => String(v)).nullish(),
      items: z.array(z.record(z.unknown())).default([]),
      payments: z.array(z.record(z.unknown())).default([]),
      notes: z.string().nullish(),
      dueDate: z.string().nullish(),
    });

    const parsed = draftSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ success: false, message: 'Invalid invoice payload' }, { status: 400 });

    const draft = parsed.data;
    const invoiceNumber = await nextDocumentNumber('invoice', 'INV', 1000);
    const newInvoice = await SanityStore.create('invoice', {
      invoiceNumber, customerId: draft.customerId, items: draft.items, payments: draft.payments, notes: draft.notes, dueDate: draft.dueDate,
      status: 'DRAFT', totalAmount: 0, finalAmount: 0, grandTotal: 0, paidAmount: 0, balanceAmount: 0,
      invoiceDate: new Date().toISOString(), createdBy: authGuard.id,
    });
    return NextResponse.json({ success: true, data: newInvoice });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
