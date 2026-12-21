import { GET } from "@/app/api/payments/[id]/route";
import { serverGet } from "@/lib/server/api";
import { PaymentDetailView, type PaymentResponse } from "./PaymentDetailView";

/** Rendered on the server with the payment already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const served = id ? await serverGet<PaymentResponse>(GET, `/payments/${encodeURIComponent(id)}`, { params: { id } }) : null;
  return <PaymentDetailView id={id} served={served} />;
}
