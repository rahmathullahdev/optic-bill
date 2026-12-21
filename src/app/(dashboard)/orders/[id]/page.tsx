import { GET as getInvoice } from "@/app/api/invoices/[id]/route";
import { GET as getCustomer } from "@/app/api/customers/[id]/route";
import { GET as getSettings } from "@/app/api/settings/route";
import { GET as getReturns } from "@/app/api/sales-returns/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiInvoice } from "@/types/order";
import type { ApiCustomer } from "@/types/customer";
import type { ApiSettings } from "@/services/settings.service";
import type { OrderReturn } from "@/components/orders/details/OrderReturnsCard";
import { OrderDetailsView, type OrderDetailsBundle } from "./OrderDetailsView";

/** Rendered on the server with the order, its customer, the shop settings and its returns already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const inv = await serverGet<{ data: ApiInvoice }>(getInvoice, `/invoices/${encodeURIComponent(id)}`, { params: { id } });
  if (!inv) return <OrderDetailsView id={id} served={null} />;
  const invoice = { ...inv.data.data, id: String(inv.data.data.id ?? id) };
  const cid = invoice.customerId ? String(invoice.customerId) : "";
  const [customer, settings, returns] = await Promise.all([
    cid ? serverGet<{ data: ApiCustomer }>(getCustomer, `/customers/${encodeURIComponent(cid)}`, { params: { id: cid } }) : null,
    serverGet<{ data: ApiSettings }>(getSettings, "/settings"),
    serverGet<{ data: OrderReturn[] }>(getReturns, `/sales-returns?invoiceId=${encodeURIComponent(invoice.id)}`),
  ]);
  const served = await envelope<OrderDetailsBundle>({
    invoice,
    customer: customer ? { ...customer.data.data, id: String(customer.data.data.id) } : null,
    settings: settings?.data.data ?? null,
    returns: returns?.data.data ?? [],
  });
  return <OrderDetailsView id={id} served={served} />;
}
