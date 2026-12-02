import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { parseRange, invoicesInRange, loadInvoices, invoiceTotal, paymentsByMethod } from '@/lib/reports';

export async function GET(req: Request) {
  const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth;
  const range = parseRange(req.url);
  const invoices = invoicesInRange(await loadInvoices(), range);
  const gross = invoices.reduce((s,i)=>s+invoiceTotal(i),0);
  const paid = invoices.reduce((s,i)=>s+Number(i.paidAmount||0),0);
  const byMethod = paymentsByMethod(invoices);

  const allReturns = await SanityStore.fetchAll('salesReturn').catch(() => []);
  const rangeReturns = allReturns.filter((r: any) => {
    const raw = r.returnDate || r.createdAt;
    if (!raw) return false;
    const d = new Date(raw);
    return !Number.isNaN(d.getTime()) && d >= range.start && d <= range.end;
  });
  const totalRefunds = rangeReturns.reduce((s: number, r: any) => s + Number(r.refundAmount || r.totalAmount || 0), 0);

  const payments = Object.entries(byMethod)
    .filter(([, amount]) => amount > 0)
    .map(([method, amount]) => ({ method, amount: Math.round(amount) / 100 }));

  return NextResponse.json({
    success: true,
    data: {
      range: range.label,
      summary: { invoiceCount: invoices.length, grossSales: gross, amountCollected: paid, balanceDue: Math.max(0, gross - paid) },
      paymentsByMethod: byMethod,
      sales: { totalInvoices: invoices.length, totalSales: Math.round(gross) / 100 },
      returns: { totalReturns: rangeReturns.length, totalRefunds: Math.round(totalRefunds) / 100 },
      payments,
    },
  });
}
