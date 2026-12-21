import { GET } from "@/app/api/customers/route";
import { serverGet } from "@/lib/server/api";
import { readSearchParams, type PageSearchParams } from "@/lib/server/search-params";
import { customersEndpoint, parseCustomerUrlState } from "@/lib/customers/url-state";
import { CustomersView, type CustomersResponse } from "./CustomersView";

/** Rendered on the server with the first page of customers for the filters in the address. */
export default async function CustomersPage({ searchParams }: { searchParams: PageSearchParams }) {
  const state = parseCustomerUrlState(await readSearchParams(searchParams));
  const served = await serverGet<CustomersResponse>(GET, customersEndpoint(state));
  return <CustomersView served={served} />;
}
