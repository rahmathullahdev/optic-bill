import { GET } from "@/app/api/customers/[id]/route";
import { serverGet } from "@/lib/server/api";
import { CustomerProfileView, type CustomerProfileViewResponse } from "./CustomerProfileView";

/** Rendered on the server with the record already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const served = id && id !== "undefined" ? await serverGet<CustomerProfileViewResponse>(GET, `/customers/${id}?includePrescriptions=true`, { params: { id } }) : null;
  return <CustomerProfileView id={id} served={served} />;
}
