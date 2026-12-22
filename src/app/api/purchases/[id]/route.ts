import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import type { Patch } from '@sanity/client';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { buildPurchaseFields, gstUpdates } from '@/lib/purchases/totals';
import { branchContext, branchTag } from '@/lib/branches';
import { powerProblem } from '@/lib/purchases/powers';
import { receivePurchaseItems, creditVendorPurchase, applyPurchaseEdit } from '@/lib/purchases/apply-stock';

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
    if (body.taxLedgerId !== undefined) updatedFields.taxLedgerId = body.taxLedgerId || null;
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
    const isCancelled = String(purchase.status || '').toUpperCase() === 'CANCELLED';
    if (itemsChanged) {
      if (!wasDraft && isCancelled) {
        return NextResponse.json({ success: false, message: 'A cancelled purchase cannot be edited.' }, { status: 409 });
      }
      if (!wasDraft && authGuard.role !== 'ADMIN') {
        return NextResponse.json({ success: false, message: 'Only an admin can edit a completed purchase bill.' }, { status: 403 });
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

    const problem = powerProblem(updatedFields.items || []);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });
    // The receiving branch can change only until the goods are in stock.
    const { branch } = await branchContext(wasDraft && body.branchId !== undefined ? body.branchId : purchase.branchId);
    if (wasDraft) Object.assign(updatedFields, branchTag(branch));
    // Stock, pieces, supplier total and the bill itself change in one write.
    let tx = SanityStore.transaction();
    const completingDraft = wasDraft && nextStatus !== undefined && nextStatus !== 'DRAFT' && nextStatus !== 'CANCELLED';
    if (completingDraft) {
      const vendorId = updatedFields.vendorId ?? purchase.vendorId ?? purchase.supplierId;
      const items = updatedFields.items ?? purchase.items ?? [];
      if (!vendorId) return NextResponse.json({ success: false, message: 'Supplier is required to complete this purchase' }, { status: 400 });
      if (items.length === 0) return NextResponse.json({ success: false, message: 'Add at least one item before completing' }, { status: 400 });
      const taxRule = updatedFields.taxRule ?? purchase.taxRule;
      tx = await receivePurchaseItems(items, { purchaseNumber: purchase.purchaseOrderNumber || purchase.id, purchaseId: purchase.id, taxRule, userId: authGuard.id, branch, updateGstOf: gstUpdates(body) }, tx);
      tx = await creditVendorPurchase(vendorId, Number(updatedFields.netAmount ?? purchase.netAmount ?? purchase.totalAmount ?? 0), tx);
      updatedFields.receivedAt = new Date().toISOString();
    }

    // Editing a bill that was already received: move stock by the difference,
    // correct the supplier total, and keep the previous version in the history.
    const editingCompleted = !wasDraft && !isCancelled && (itemsChanged || body.billNumber !== undefined || body.challanNumber !== undefined || body.purchaseDate !== undefined || body.vendorId !== undefined || body.supplierId !== undefined || body.notes !== undefined);
    if (editingCompleted) {
      const snapshot = (p: any) => ({
        billNumber: p.billNumber ?? null,
        challanNumber: p.challanNumber ?? null,
        purchaseDate: p.purchaseDate ?? null,
        vendorId: p.vendorId ?? p.supplierId ?? null,
        vendorName: p.vendorName ?? null,
        notes: p.notes ?? null,
        taxRule: p.taxRule ?? null,
        items: Array.isArray(p.items) ? p.items : [],
        additionalDiscount: Number(p.additionalDiscount) || 0,
        otherCost: Number(p.otherCost) || 0,
        netAmount: Number(p.netAmount ?? p.totalAmount) || 0,
      });
      const before = snapshot(purchase);
      const after = snapshot({ ...purchase, ...updatedFields });
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        if (itemsChanged) {
          tx = await applyPurchaseEdit(before.items, after.items, { purchaseNumber: purchase.billNumber || purchase.purchaseOrderNumber || purchase.id, purchaseId: purchase.id, taxRule: after.taxRule, userId: authGuard.id, branch, updateGstOf: gstUpdates(body) }, tx);
          const delta = after.netAmount - before.netAmount;
          if (delta !== 0) tx = await creditVendorPurchase(after.vendorId || undefined, delta, tx);
        }
        const history = Array.isArray(purchase.editHistory) ? purchase.editHistory : [];
        updatedFields.editHistory = [
          ...history,
          { editedAt: new Date().toISOString(), editedBy: authGuard.id, editedByName: authGuard.fullName || authGuard.email || authGuard.id, reason: String(body.editReason || ''), before, after },
        ];
        updatedFields.lastEditedAt = new Date().toISOString();
        updatedFields.lastEditedBy = authGuard.id;
      }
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

    const patch = { ...updatedFields, updatedAt: new Date().toISOString() };
    tx = tx.patch(purchase.id, (p: Patch) => p.set(patch));
    await tx.commit();
    return NextResponse.json({ success: true, data: { ...purchase, ...patch } });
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
    const status = String(purchase.status || 'COMPLETED').toUpperCase();
    if (status === 'DRAFT') {
      await SanityStore.delete(purchase.id);
      return NextResponse.json({ success: true });
    }
    if (status === 'CANCELLED') return NextResponse.json({ success: false, message: 'This purchase is already cancelled' }, { status: 409 });

    // A received challan or bill is cancelled, not erased: stock goes back out,
    // the supplier total is reduced, and the document stays for the record.
    const returned = Number(purchase.returnedAmount) || 0;
    if (returned > 0) return NextResponse.json({ success: false, message: 'Items from this bill were already returned to the supplier; it cannot be cancelled' }, { status: 409 });
    const items = Array.isArray(purchase.items) ? purchase.items : [];
    const reason = String(new URL(req.url).searchParams.get('reason') || '');
    let tx = await applyPurchaseEdit(items, [], { purchaseNumber: purchase.billNumber || purchase.challanNumber || purchase.purchaseOrderNumber || purchase.id, purchaseId: purchase.id, taxRule: purchase.taxRule, userId: authGuard.id, branch: (await branchContext(purchase.branchId)).branch }, SanityStore.transaction());
    tx = await creditVendorPurchase(purchase.vendorId || purchase.supplierId, -(Number(purchase.netAmount ?? purchase.totalAmount) || 0), tx);
    const now = new Date().toISOString();
    tx = tx.patch(purchase.id, (p: Patch) => p.set({ status: 'CANCELLED', cancelledAt: now, cancelledBy: authGuard.id, cancelReason: reason, updatedAt: now }));
    await tx.commit();
    return NextResponse.json({ success: true, data: { id: purchase.id, status: 'CANCELLED' } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
