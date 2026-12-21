import { GET as getInvoice } from "@/app/api/invoices/[id]/route";
import { GET as getCustomer } from "@/app/api/customers/[id]/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiInvoice } from "@/types/order";
import type { ApiCustomer } from "@/types/customer";
import { EditOrderView, type EditOrderBundle } from "./EditOrderView";

/** Rendered on the server with the order and its customer already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const inv = await serverGet<{ data: ApiInvoice }>(getInvoice, `/invoices/${encodeURIComponent(id)}`, { params: { id } });
  if (!inv) return <EditOrderView id={id} served={null} />;
  const invoice = { ...inv.data.data, id: String(inv.data.data.id ?? id) };
  const cid = invoice.customerId ? String(invoice.customerId) : "";
  const customer = cid ? await serverGet<{ data: ApiCustomer }>(getCustomer, `/customers/${encodeURIComponent(cid)}`, { params: { id: cid } }) : null;
  const served = await envelope<EditOrderBundle>({ invoice, customer: customer ? { ...customer.data.data, id: String(customer.data.data.id) } : null });
  return <EditOrderView id={id} served={served} />;
}
