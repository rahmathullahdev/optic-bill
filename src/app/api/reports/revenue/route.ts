import { NextResponse } from 'next/server';
import { reportBranch } from '@/lib/branches';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import {
  parseRange,
  invoicesInRange,
  invoiceTotal,
  bucketize,
  sumBy,
  loadInvoices,
} from '@/lib/reports';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const range = parseRange(req.url);
    const invoices = await loadInvoices((await reportBranch(req)).only);
    const scoped = invoicesInRange(invoices, range);

    const totalSales = sumBy(scoped, invoiceTotal);

    // Real per-bucket totals. This route previously split the lifetime total
    // into fixed 10/15/20% slices, which produced a plausible-looking but
    // entirely fictional chart.
    const trend = bucketize(range, scoped, invoiceTotal).map((bucket) => ({
      label: bucket.label,
      sales: bucket.value,
    }));

    // The client types this as RevenueTrendData[] (report.service.ts:126), so
    // the response stays a bare array of buckets. Totals are exposed as
    // response headers rather than by wrapping the payload in an object.
    return NextResponse.json(
      { success: true, data: trend },
      {
        headers: {
          'X-Total-Sales': String(totalSales),
          'X-Invoice-Count': String(scoped.length),
          'X-Average-Sale': String(scoped.length ? Math.round(totalSales / scoped.length) : 0),
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}