import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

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

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const purchase: any = await SanityStore.fetchOne('purchase', id);
    if (!purchase) {
      return NextResponse.json({ success: false, message: 'Purchase order not found' }, { status: 404 });
    }

    const body = await req.json();
    const updatedFields: Record<string, any> = {};

    if (body.status !== undefined) updatedFields.status = body.status;
    if (body.billNumber !== undefined) updatedFields.billNumber = body.billNumber;
    if (body.challanNumber !== undefined) updatedFields.challanNumber = body.challanNumber;
    if (body.notes !== undefined) updatedFields.notes = body.notes;
    if (body.netAmount !== undefined) updatedFields.netAmount = Number(body.netAmount);
    if (body.totalAmount !== undefined) updatedFields.totalAmount = Number(body.totalAmount);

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
      const baseNet = Number(purchase.netAmount ?? purchase.totalAmount ?? 0);
      updatedFields.netAmount = Math.max(0, baseNet + adj.amount);
    }

    const updated = await SanityStore.update('purchase', purchase.id, updatedFields);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
