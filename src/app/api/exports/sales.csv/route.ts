import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { formatMoney } from '@/lib/billing';
import { invoiceTotal } from '@/lib/reports';
import { reportBranch } from '@/lib/branches';

function csv(v: unknown) {
  const s = String(v ?? '');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const invoices = ((await SanityStore.fetchAll<any>('invoice')) || []).filter((await reportBranch(req)).only);
    const headers = ['InvoiceNumber','CustomerName','CustomerPhone','GrandTotal','PaidAmount','BalanceAmount','Status','InvoiceDate'].join(',');
    const rows = invoices.map((inv: any) => {
      const grand = invoiceTotal(inv);
      const paid = Number(inv.paidAmount) || 0;
      return [inv.invoiceNumber, inv.customerName, inv.customerPhone, formatMoney(grand), formatMoney(paid), formatMoney(Math.max(0, grand - paid)), inv.status, inv.invoiceDate || inv.createdAt]
        .map(csv).join(',');
    }).join('\n');
    return new Response(`${headers}\n${rows}`, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="sales-export.csv"' },
    });
  } catch {
    return new Response('Error generating CSV', { status: 500 });
  }
}
