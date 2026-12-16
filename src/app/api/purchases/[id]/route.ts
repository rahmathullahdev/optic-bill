import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { buildPurchaseFields } from '@/lib/purchases/totals';
import { receivePurchaseItems, creditVendorPurchase } from '@/lib/purchases/apply-stock';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const purchase = await SanityStore.fetchOne('purchase', id);
    if (!purchase) {
      return NextResponse.json({ success: false, message: 'Purchase order not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: purchase });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * Updates a purchase bill.
 *
 * - Header fields (bill/challan number, notes, date, supplier) can change at any time.
 * - Items, tax rule, additional discount and other cost can change only while
 *   the bill is a DRAFT; totals are recomputed server-side.
 * - Moving a DRAFT to COMPLETED receives the items into stock exactly once.
 * - `adjustment` appends a freight/other-cost line to a completed bill.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const purchase: any = await SanityStore.fetchOne('purchase', id);
    if (!purchase) {
      return NextResponse.json({ success: false, message: 'Purchase order not found' }, { status: 404 });
    }

    const body = await req.json();
    const updatedFields: Record<string, any> = {};
    const wasDraft = String(purchase.status || 'COMPLETED').toUpperCase() === 'DRAFT';
    const nextStatus = body.status !== undefined ? String(body.status).toUpperCase() : undefined;

    if (nextStatus !== undefined) updatedFields.status = nextStatus;
    if (body.billNumber !== undefined) updatedFields.billNumber = body.billNumber;
    if (body.challanNumber !== undefined) updatedFields.challanNumber = body.challanNumber;
    if (body.notes !== undefined) updatedFields.notes = body.notes;
    if (body.purchaseDate !== undefined) updatedFields.purchaseDate = body.purchaseDate;
    if (body.vendorId !== undefined || body.supplierId !== undefined) {
      const vendorId = body.vendorId || body.supplierId;
      updatedFields.vendorId = vendorId;
      updatedFields.supplierId = vendorId;
      if (body.vendorName !== undefined) updatedFields.vendorName = body.vendorName;
    }

    const itemsChanged = body.items !== undefined || body.taxRule !== undefined || body.additionalDiscount !== undefined || body.otherCost !== undefined;
    if (itemsChanged) {
      if (!wasDraft) {
        return NextResponse.json({ success: false, message: 'Items of a completed purchase cannot be edited. Use a purchase return instead.' }, { status: 409 });
      }
      Object.assign(
        updatedFields,
        buildPurchaseFields({
          items: body.items ?? purchase.items ?? [],
          taxRule: body.taxRule ?? purchase.taxRule,
          additionalDiscount: body.additionalDiscount ?? purchase.additionalDiscount,
          otherCost: body.otherCost ?? purchase.otherCost,
        })
      );
    }

    const completingDraft = wasDraft && nextStatus !== undefined && nextStatus !== 'DRAFT' && nextStatus !== 'CANCELLED';
    if (completingDraft) {
      const vendorId = updatedFields.vendorId ?? purchase.vendorId ?? purchase.supplierId;
      const items = updatedFields.items ?? purchase.items ?? [];
      if (!vendorId) return NextResponse.json({ success: false, message: 'Supplier is required to complete this purchase' }, { status: 400 });
      if (items.length === 0) return NextResponse.json({ success: false, message: 'Add at least one item before completing' }, { status: 400 });
      const taxRule = updatedFields.taxRule ?? purchase.taxRule;
      await receivePurchaseItems(items, { purchaseNumber: purchase.purchaseOrderNumber || purchase.id, taxRule, userId: authGuard.id });
      await creditVendorPurchase(vendorId, Number(updatedFields.netAmount ?? purchase.netAmount ?? purchase.totalAmount ?? 0));
      updatedFields.receivedAt = new Date().toISOString();
    }

    if (body.adjustment) {
      const adj = {
        type: String(body.adjustment.type || 'FREIGHT'),
        amount: Number(body.adjustment.amount) || 0,
        notes: String(body.adjustment.notes || ''),
        recordedAt: new Date().toISOString(),
        recordedBy: authGuard.id,
      };
      const existingAdjustments = Array.isArray(purchase.adjustments) ? purchase.adjustments : [];
      updatedFields.adjustments = [...existingAdjustments, adj];
      const baseNet = Number(updatedFields.netAmount ?? purchase.netAmount ?? purchase.totalAmount ?? 0);
      updatedFields.netAmount = Math.max(0, baseNet + adj.amount);
      updatedFields.totalAmount = updatedFields.netAmount;
    }

    const updated = await SanityStore.update('purchase', purchase.id, updatedFields);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const purchase: any = await SanityStore.fetchOne('purchase', id);
    if (!purchase) return NextResponse.json({ success: false, message: 'Purchase order not found' }, { status: 404 });
    if (String(purchase.status || 'COMPLETED').toUpperCase() !== 'DRAFT') {
      return NextResponse.json({ success: false, message: 'Only draft purchases can be deleted' }, { status: 409 });
    }
    await SanityStore.delete(purchase.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
