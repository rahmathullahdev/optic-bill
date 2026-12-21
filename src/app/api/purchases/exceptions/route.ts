import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { challanLines, isPendingChallan, type ChallanLine } from '@/lib/purchases/challan';
import type { PurchaseExceptions } from '@/lib/purchases/exceptions';

/**
 * The purchase side of Purchases → Exceptions & Adjustments: draft bills,
 * pending challans with how much of each is already sold, the bills that
 * carry an adjustment, and a short list of every bill to adjust. Every bill,
 * return and product is read here, so the browser does not have to load them.
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const [purchases, returns] = await Promise.all([
      SanityStore.fetchAllCached<any>('purchase'),
      SanityStore.fetchAllCached<any>('purchaseReturn'),
    ]);

    const challans = purchases.filter(isPendingChallan);
    // "Sold already?" needs the stock left of each product on a pending challan.
    const productIds = [...new Set(challans.flatMap((c: any) => (Array.isArray(c.items) ? c.items : []).map((i: any) => String(i.productId || '')).filter(Boolean)))];
    const products = productIds.length ? await SanityStore.fetchMany('product', productIds) : [];
    const lines: Record<string, ChallanLine[]> = Object.fromEntries(challanLines(challans, { purchases, returns, products }));

    const data: PurchaseExceptions = {
      drafts: purchases.filter((p: any) => String(p.status || '').toUpperCase() === 'DRAFT'),
      challans,
      challanLines: lines,
      adjusted: purchases.filter((p: any) => Array.isArray(p.adjustments) && p.adjustments.length > 0),
      bills: purchases.map((p: any) => ({ id: String(p.id), billNumber: p.billNumber, purchaseOrderNumber: p.purchaseOrderNumber, netAmount: p.netAmount, totalAmount: p.totalAmount })),
    };
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
