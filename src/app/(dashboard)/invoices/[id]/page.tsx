import { GET } from "@/app/api/invoices/[id]/route";
import { serverGet } from "@/lib/server/api";
import { InvoiceDetailView, type InvoiceDetailViewResponse } from "./InvoiceDetailView";

/** Rendered on the server with the record already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const served = id && id !== "undefined" ? await serverGet<InvoiceDetailViewResponse>(GET, `/invoices/${id}`, { params: { id } }) : null;
  return <InvoiceDetailView id={id} served={served} />;
}
