import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  try {
    const { id } = await params;
    const body = await req.json();
    const product: any = await SanityStore.fetchOne('product', String(body.productId));
    if (!product) return NextResponse.json({ success: false, message: 'Lens product not found' }, { status: 404 });
    const grid = Array.isArray(body.lensGrid) ? body.lensGrid : [];
    const totalQty = grid.reduce((sum:number, c:any)=>sum + (Number(c.qty) || 0), 0);
    const previousQuantity = Number(product.stockQuantity ?? product.stock ?? 0);
    const nextQuantity = previousQuantity + totalQty;
    await SanityStore.update('product', product.id, { stockQuantity: nextQuantity, stock: nextQuantity });
    const movement = await SanityStore.create('inventoryMovement', { productId: product.id, productName: product.name, movementType: 'PURCHASE', quantity: totalQty, previousQuantity, newQuantity: nextQuantity, referenceId: id, referenceType: 'PURCHASE', notes: `Lens grid ingest (${grid.length} power combinations)`, movementDate: new Date().toISOString(), createdBy: auth.id });
    await SanityStore.create('lensGridEntry', { purchaseId: id, productId: product.id, locationId: body.locationId, cells: grid, totalQty, createdAt: new Date().toISOString() });
    return NextResponse.json({ success: true, data: { movement, totalQty } });
  } catch (error: any) { return NextResponse.json({ success: false, message: error.message }, { status: 500 }); }
}
