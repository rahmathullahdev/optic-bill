import { GET as getCustomer } from "@/app/api/customers/[id]/route";
import { GET as getHistory } from "@/app/api/prescriptions/customer/[customerId]/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiCustomer } from "@/types/customer";
import type { Prescription } from "@/types/prescription";
import { CustomerPrescriptionsView, type CustomerPrescriptionsBundle } from "./CustomerPrescriptionsView";

/** Rendered on the server with the customer and their prescriptions already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const valid = Boolean(id) && id !== "undefined";
  const [customer, history] = valid
    ? await Promise.all([
        serverGet<{ data: ApiCustomer }>(getCustomer, `/customers/${encodeURIComponent(id)}`, { params: { id } }),
        serverGet<{ data: Prescription[] }>(getHistory, `/prescriptions/customer/${id}`, { params: { customerId: id } }),
      ])
    : [null, null];
  const served = customer && history
    ? await envelope<CustomerPrescriptionsBundle>({ customer: { ...customer.data.data, id: String(customer.data.data.id) }, history: history.data.data })
    : null;
  return <CustomerPrescriptionsView id={id} served={served} />;
}
