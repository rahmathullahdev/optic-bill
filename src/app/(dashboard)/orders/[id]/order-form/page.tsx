import { GET as getInvoice } from "@/app/api/invoices/[id]/route";
import { GET as getCustomer } from "@/app/api/customers/[id]/route";
import { GET as getSettings } from "@/app/api/settings/route";
import { GET as getPrescription } from "@/app/api/prescriptions/[id]/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiInvoice } from "@/types/order";
import type { ApiCustomer } from "@/types/customer";
import type { ApiSettings } from "@/services/settings.service";
import type { Prescription } from "@/types/prescription";
import { OrderFormView, type OrderFormBundle } from "./OrderFormView";

/** Rendered on the server with the order, its customer, the shop settings and the prescriptions on it already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const inv = await serverGet<{ data: ApiInvoice }>(getInvoice, `/invoices/${encodeURIComponent(id)}`, { params: { id } });
  if (!inv) return <OrderFormView id={id} served={null} />;
  const invoice = { ...inv.data.data, id: String(inv.data.data.id ?? id) };
  const cid = invoice.customerId ? String(invoice.customerId) : "";
  const rxIds = Array.from(new Set((invoice.lines || []).map((l) => l.prescriptionId).filter(Boolean).map(String)));
  const [customer, settings, rxList] = await Promise.all([
    cid ? serverGet<{ data: ApiCustomer }>(getCustomer, `/customers/${encodeURIComponent(cid)}`, { params: { id: cid } }) : null,
    serverGet<{ data: ApiSettings }>(getSettings, "/settings"),
    Promise.all(rxIds.map((rid) => serverGet<{ data: Prescription }>(getPrescription, `/prescriptions/${rid}`, { params: { id: rid } }))),
  ]);
  const prescriptions: Record<string, Prescription> = {};
  rxList.forEach((rx) => { if (rx?.data.data) prescriptions[String(rx.data.data.id)] = rx.data.data; });
  const served = await envelope<OrderFormBundle>({
    invoice,
    customer: customer ? { ...customer.data.data, id: String(customer.data.data.id) } : null,
    settings: settings?.data.data ?? null,
    prescriptions,
  });
  return <OrderFormView id={id} served={served} />;
}
