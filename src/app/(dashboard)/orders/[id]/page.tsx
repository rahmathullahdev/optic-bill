import { GET as getInvoice } from "@/app/api/invoices/[id]/route";
import { GET as getSettings } from "@/app/api/settings/route";
import { GET as getReturns } from "@/app/api/sales-returns/route";
import { GET as getLabJobs } from "@/app/api/lab-jobs/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiInvoice } from "@/types/order";
import type { ApiCustomer } from "@/types/customer";
import type { ApiSettings } from "@/services/settings.service";
import type { ApiLabJob } from "@/services/lab-job.service";
import type { OrderReturn } from "@/components/orders/details/OrderReturnsCard";
import { OrderDetailsView, type OrderDetailsBundle } from "./OrderDetailsView";

/**
 * Rendered on the server with the order, its customer, the shop settings, its returns and its lab jobs already
 * loaded, all asked for at once (Bug 24): the customer comes with the order itself, and the returns and jobs are
 * keyed on the id in the link.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const related = (key: string) => Promise.all([
    serverGet<{ data: OrderReturn[] }>(getReturns, `/sales-returns?invoiceId=${encodeURIComponent(key)}`),
    serverGet<{ data: ApiLabJob[] }>(getLabJobs, `/lab-jobs?invoiceId=${encodeURIComponent(key)}`),
  ]);
  const [inv, settings, [returns, labJobs]] = await Promise.all([
    serverGet<{ data: ApiInvoice }>(getInvoice, `/invoices/${encodeURIComponent(id)}`, { params: { id } }),
    serverGet<{ data: ApiSettings }>(getSettings, "/settings"),
    related(id),
  ]);
  if (!inv) return <OrderDetailsView id={id} served={null} />;
  const invoice = { ...inv.data.data, id: String(inv.data.data.id ?? id) };
  // Opened by an older form of the id: the returns and jobs are keyed on the record's own id.
  const [ownReturns, ownJobs] = invoice.id === id ? [returns, labJobs] : await related(invoice.id);
  const c = invoice.customer;
  const served = await envelope<OrderDetailsBundle>({
    invoice,
    customer: c && c.id ? ({ id: String(c.id), fullName: c.fullName, phone: c.phone, email: c.email, address: c.address, customerCode: c.customerCode } as unknown as ApiCustomer) : null,
    settings: settings?.data.data ?? null,
    returns: ownReturns?.data.data ?? [],
    labJobs: ownJobs?.data.data ?? [],
  });
  return <OrderDetailsView id={id} served={served} />;
}
