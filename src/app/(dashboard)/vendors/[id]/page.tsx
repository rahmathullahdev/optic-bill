import { GET as getVendor } from "@/app/api/vendors/[id]/route";
import { GET as getLedger } from "@/app/api/vendors/[id]/ledger/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { VendorLedger } from "@/lib/vendors/ledger";
import { VendorDetailView, type VendorDetailBundle } from "./VendorDetailView";

/** Rendered on the server with the supplier and their ledger already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [vendor, ledger] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    serverGet<{ data: any }>(getVendor, `/vendors/${encodeURIComponent(id)}`, { params: { id } }),
    serverGet<{ data: VendorLedger }>(getLedger, `/vendors/${encodeURIComponent(id)}/ledger`, { params: { id } }),
  ]);
  const served = vendor && ledger
    ? await envelope<VendorDetailBundle>({ vendor: { ...vendor.data.data, id: String(vendor.data.data.id), name: vendor.data.data.name || vendor.data.data.companyName }, ledger: ledger.data.data })
    : null;
  return <VendorDetailView id={id} served={served} />;
}
