import { GET } from "@/app/api/prescriptions/[id]/route";
import { serverGet } from "@/lib/server/api";
import { EditPrescriptionView, type PrescriptionResponse } from "./EditPrescriptionView";

/** Rendered on the server with the prescription already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const served = id && id !== "undefined" ? await serverGet<PrescriptionResponse>(GET, `/prescriptions/${id}`, { params: { id } }) : null;
  return <EditPrescriptionView id={id} served={served} />;
}
