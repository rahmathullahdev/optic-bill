import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchTag, loadBranches, branchById } from '@/lib/branches';
import { IN_TRANSIT, transferPatch } from '@/lib/inventory/stock';
import type { StockTransfer } from '@/lib/inventory/transfers';
import { findUnits, moveUnit } from '@/lib/inventory/units';
import { SanityStore } from '@/lib/sanity/db';

const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  const transfer = await SanityStore.fetchOne('stockTransfer', (await params).id);
  return transfer ? NextResponse.json({ success: true, data: transfer }) : fail('Transfer not found', 404);
}

/** PUT { action: 'receive' | 'cancel' }: the goods arrive, or go back to where they came from. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const { action } = await req.json().catch(() => ({}));
    if (action !== 'receive' && action !== 'cancel') return fail('Choose receive or cancel');
    const { data: [transfer] } = await SanityStore.fetchPaged<StockTransfer & { rev: string }>('stockTransfer', '_id == $id', { id: (await params).id }, 'order(_createdAt desc)', '[0...1]', '{ ..., "rev": _rev }');
    if (!transfer) return fail('Transfer not found', 404);
    if (transfer.status !== 'PENDING') return fail(`This transfer is already ${transfer.status.toLowerCase()}`, 409);
    const all = await loadBranches();
    const target = branchById(all, action === 'receive' ? transfer.toBranchId : transfer.fromBranchId);
    const [products, units] = await Promise.all([
      SanityStore.fetchMany<any>('product', transfer.items.map((i) => i.productId)),
      findUnits('barcode in $codes && status == "IN_TRANSFER"', { codes: transfer.items.flatMap((i) => i.unitBarcodes || []) }),
    ]);
    const now = new Date().toISOString();
    const status = action === 'receive' ? 'RECEIVED' : 'CANCELLED';
    let tx: any = SanityStore.transaction().patch(transfer.id, (p: any) => p.ifRevisionId(transfer.rev).set({ status, closedAt: now, closedBy: auth.id, closedByName: auth.fullName || auth.email, updatedAt: now }));
    for (const item of transfer.items) {
      const product = products.find((p) => p.id === item.productId);
      if (product) tx = tx.patch(product.id, (p: any) => transferPatch(p, product, item.quantity, IN_TRANSIT, target?.stockKey || null));
    }
    for (const unit of units) tx = moveUnit(tx, unit, 'AVAILABLE', `${action === 'receive' ? 'Received at' : 'Transfer cancelled, back at'} ${target?.name || 'the shop'}, ${transfer.transferNumber}`, auth.id, branchTag(target));
    await tx.commit();
    return NextResponse.json({ success: true, data: { id: transfer.id, status } });
  } catch (error: any) {
    return fail(error?.statusCode === 409 ? 'Someone else just changed this transfer. Reload the page.' : error.message, error?.statusCode === 409 ? 409 : 500);
  }
}
