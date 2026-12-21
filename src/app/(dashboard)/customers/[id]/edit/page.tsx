import { GET } from "@/app/api/customers/[id]/route";
import { GET as getSettings } from "@/app/api/settings/route";
import { envelope, serverGet } from "@/lib/server/api";
import type { ApiSettings } from "@/services/settings.service";
import { EditCustomerView, type EditCustomerViewResponse } from "./EditCustomerView";

/** Rendered on the server with the record and the shop's form settings already loaded. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [served, settings] = id && id !== "undefined"
    ? await Promise.all([
        serverGet<EditCustomerViewResponse>(GET, `/customers/${id}`, { params: { id } }),
        serverGet<{ data: ApiSettings }>(getSettings, "/settings"),
      ])
    : [null, null];
  return <EditCustomerView id={id} served={served} settings={settings ? await envelope<ApiSettings>(settings.data.data) : null} />;
}
