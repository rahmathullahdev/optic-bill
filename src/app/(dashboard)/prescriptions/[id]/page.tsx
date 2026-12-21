import { GET as getPrescription } from "@/app/api/prescriptions/[id]/route";
import { GET as getCustomer } from "@/app/api/customers/[id]/route";
import { GET as getHistory } from "@/app/api/prescriptions/customer/[customerId]/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiCustomer } from "@/types/customer";
import type { Prescription } from "@/types/prescription";
import { PrescriptionDetailView, type PrescriptionDetailBundle } from "./PrescriptionDetailView";

/** Rendered on the server with the prescription, its patient and the patient's history already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rx = id && id !== "undefined" ? await serverGet<{ data: Prescription }>(getPrescription, `/prescriptions/${id}`, { params: { id } }) : null;
  if (!rx) return <PrescriptionDetailView id={id} served={null} />;
  const prescription = rx.data.data;
  const cid = prescription?.customerId ? String(prescription.customerId) : "";
  const [customer, history] = cid
    ? await Promise.all([
        serverGet<{ data: ApiCustomer }>(getCustomer, `/customers/${encodeURIComponent(cid)}`, { params: { id: cid } }),
        serverGet<{ data: Prescription[] }>(getHistory, `/prescriptions/customer/${cid}`, { params: { customerId: cid } }),
      ])
    : [null, null];
  const served = await envelope<PrescriptionDetailBundle>({
    prescription,
    customer: customer ? { ...customer.data.data, id: String(customer.data.data.id) } : null,
    history: history?.data.data ?? [],
  });
  return <PrescriptionDetailView id={id} served={served} />;
}
