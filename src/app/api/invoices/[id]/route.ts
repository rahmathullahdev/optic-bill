import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { messageAboutBill } from '@/lib/messages/send';
import { confirmSale } from '@/lib/invoices/confirm';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadInvoiceItems } from '@/lib/invoices/items';
import { applyInvoiceEdit, InvoiceEditError } from '@/lib/invoices/edit';
import { flatLineDiscount } from '@/lib/invoices/line-discount';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const invoice: any = await SanityStore.fetchOne('invoice', id);
    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    const invId = invoice.id || invoice._id || id;
    const numId = String(invId).replace(/^invoice\./, '');

    // Fetch related items, payments, and customer if not embedded directly on document
    let items = invoice.items || invoice.lines || [];
    let payments = invoice.payments || [];
    let customer = invoice.customer || null;

    const queries: Promise<any>[] = [];

    if (!items || items.length === 0) {
      queries.push(
        loadInvoiceItems(invoice).then((res) => {
          items = res;
        })
      );
    }

    if (!payments || payments.length === 0) {
      queries.push(
        SanityStore.fetchAll(
          'payment',
          `(invoiceId == $invId || invoiceId == $numId || invoiceId == $fullId)`,
          { invId: String(invId), numId: String(numId), fullId: 'invoice.' + numId }
        ).then((res) => {
          payments = res;
        })
      );
    }

    if (!customer && invoice.customerId) {
      const cid = String(invoice.customerId);
      const numCid = cid.replace(/^customer\./, '');
      // By document id first (indexed, see SanityStore.fetchOne); the older forms of the id only if that finds nothing.
      queries.push(
        SanityStore.fetchOne('customer', cid)
          .then((res) => res || (numCid !== cid ? SanityStore.fetchOne('customer', numCid) : null))
          .then((res) => res || SanityStore.findWhere('customer', `(_id == $fullCid || id == $numCid)`, { numCid, fullCid: 'customer.' + numCid }))
          .then((res) => {
            customer = res;
          })
      );
    }

    if (queries.length > 0) {
      await Promise.all(queries);
    }

    const formattedLines = (items || []).map((item: any, idx: number) => ({
      id: item.id || item._id || String(idx),
      productId: item.productId,
      productSku: item.snapshotSku || item.sku || item.productSku || '',
      sku: item.snapshotSku || item.sku || item.productSku || '',
      productName: item.snapshotName || item.name || item.productName || `Item ${item.productId}`,
      name: item.snapshotName || item.name || item.productName || `Item ${item.productId}`,
      quantity: Number(item.quantity) || 1,
      unitPrice: Number(item.snapshotPrice ?? item.price ?? item.unitPrice ?? 0),
      price: Number(item.snapshotPrice ?? item.price ?? item.unitPrice ?? 0),
      gstPercent: Number(item.snapshotTaxPercent ?? item.gstPercent ?? 0),
      subtotal: Number(item.lineTotal ?? item.total ?? item.subtotal ?? 0),
      lineTotal: Number(item.lineTotal ?? item.total ?? item.subtotal ?? 0),
      discountPercent: Number(item.discountPercent ?? 0),
      flatDiscount: flatLineDiscount(item, invoice.comboByProduct?.[String(item.productId)]),
      nonChargeable: item.nonChargeable === true,
      // Prescription the lens was made to (snapshot taken at checkout).
      prescriptionId: item.prescriptionId || undefined,
      prescriptionNumber: item.prescriptionNumber || undefined,
      rxEyes: item.rxEyes || undefined,
      rxPower: item.rxPower || undefined,
      wearing: item.wearing || undefined,
      hsnCode: item.hsnCode || undefined,
      saleUnit: item.saleUnit || undefined,
      unitFactor: item.unitFactor || undefined,
      powers: item.powers || undefined,
      unitBarcodes: item.unitBarcodes || undefined,
    }));

    const formattedPayments = (payments || []).map((p: any, idx: number) => ({
      id: p.id || p._id || String(idx),
      amount: Number(p.amount) || 0,
      paymentMethod: p.paymentMethod || p.method || 'CASH',
      method: p.paymentMethod || p.method || 'CASH',
      referenceNumber: p.referenceNumber || p.reference || '',
      notes: p.notes || '',
      createdAt: p.createdAt || p.date || p.recordedAt || invoice.createdAt || new Date().toISOString(),
      date: p.date || p.createdAt || p.recordedAt || invoice.createdAt || new Date().toISOString(),
    }));

    let formattedCustomer = null;
    if (customer) {
      formattedCustomer = {
        id: customer.id || customer._id,
        name: customer.fullName || customer.name || invoice.customerName || 'Customer',
        fullName: customer.fullName || customer.name || invoice.customerName || 'Customer',
        phone: customer.phone || invoice.customerPhone || '',
        email: customer.email || '',
        address: customer.address || '',
      };
    } else if (invoice.customerName) {
      formattedCustomer = {
        id: invoice.customerId || '',
        name: invoice.customerName,
        fullName: invoice.customerName,
        phone: invoice.customerPhone || '',
        email: '',
        address: '',
      };
    }

    const grandTotal = Number(invoice.grandTotal ?? invoice.finalAmount ?? invoice.totalAmount ?? 0);
    const amountPaid = Number(invoice.amountPaid ?? invoice.paidAmount ?? 0);
    const balanceAmount = Number(invoice.balanceAmount ?? Math.max(0, grandTotal - amountPaid));

    return NextResponse.json({
      success: true,
      data: {
        ...invoice,
        subtotal: Number(invoice.subtotal ?? invoice.grossAmount ?? invoice.totalAmount ?? 0),
        taxTotal: Number(invoice.taxTotal ?? invoice.taxAmount ?? 0),
        discountTotal: Number(invoice.discountTotal ?? invoice.discountAmount ?? 0),
        grandTotal,
        finalAmount: grandTotal,
        amountPaid,
        paidAmount: amountPaid,
        balanceAmount,
        status: invoice.status || 'COMPLETED',
        paymentStatus: invoice.paymentStatus || (balanceAmount === 0 ? 'PAID' : 'PARTIAL'),
        lines: formattedLines,
        items: formattedLines,
        payments: formattedPayments,
        customer: formattedCustomer,
        customerName: formattedCustomer?.name || invoice.customerName || 'Walk-in Customer',
        customerPhone: formattedCustomer?.phone || invoice.customerPhone || '',
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Fields a client is allowed to change on an existing invoice.
 *
 * Money fields (totalAmount, finalAmount, grandTotal, paidAmount,
 * balanceAmount, taxTotal, status, invoiceNumber) are deliberately NOT
 * editable: this route used to pass the raw request body straight to
 * SanityStore.update, so any caller could rewrite any invoice's amounts.
 * Adjustments must go through checkout / payments / void. `items` takes only
 * product ids, quantities and discounts; lib/invoices/edit prices them.
 */
const EDITABLE_FIELDS = ['notes', 'dueDate', 'deliveryDate', 'deliveryStatus', 'customerId'] as const;

const itemsSchema = z.array(z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive().max(9999),
  discountPercent: z.number().min(0).max(100).optional(),
  discountAmount: z.number().min(0).optional(),
  nonChargeable: z.boolean().optional(),
})).min(1, 'An invoice must contain at least one item');

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    const invoice = await SanityStore.fetchOne('invoice', id);
    if (!invoice) {
      return NextResponse.json({ success: false, message: 'Invoice not found' }, { status: 404 });
    }

    if ((invoice as any).status === 'VOID') {
      return NextResponse.json(
        { success: false, message: 'A voided invoice cannot be edited' },
        { status: 409 }
      );
    }

    const patchData: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (field in body) patchData[field] = body[field];
    }

    let edit: Awaited<ReturnType<typeof applyInvoiceEdit>> | undefined;
    if (body.items !== undefined) {
      if (authGuard.role !== 'ADMIN') {
        return NextResponse.json({ success: false, message: 'Only an admin can change the items on a bill' }, { status: 403 });
      }
      const items = itemsSchema.safeParse(body.items);
      if (!items.success) return NextResponse.json({ success: false, message: items.error.issues[0].message }, { status: 400 });
      edit = await applyInvoiceEdit(String((invoice as any).id), items.data, {
        user: { id: authGuard.id, name: authGuard.fullName || authGuard.email },
        reason: String(body.editReason || '').trim().slice(0, 500),
        preview: body.preview === true,
      });
      if (body.preview === true || Object.keys(patchData).length === 0) return NextResponse.json({ success: true, data: { id, ...edit } });
    }

    if (Object.keys(patchData).length === 0) {
      return NextResponse.json(
        { success: false, message: 'No editable fields supplied' },
        { status: 400 }
      );
    }

    const updated = await SanityStore.update('invoice', id, patchData);
    if (patchData.deliveryStatus === 'DELIVERED') {
      await confirmSale(String((invoice as any).id), authGuard.id);
      messageAboutBill('FEEDBACK', String((invoice as any).id));
    }
    return NextResponse.json({ success: true, data: updated, edit });
  } catch (error: any) {
    if (error instanceof InvoiceEditError) return NextResponse.json({ success: false, message: error.message }, { status: error.status });
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
