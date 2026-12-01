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
  return NextResponse.json({ success:true, data:{ range: range.label, summary:{ invoiceCount: invoices.length, grossSales:gross, amountCollected:paid, balanceDue: Math.max(0,gross-paid) }, paymentsByMethod: byMethod }});
}
