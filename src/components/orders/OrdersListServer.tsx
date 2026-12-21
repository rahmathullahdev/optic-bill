import { GET } from "@/app/api/invoices/route";
import { serverGet } from "@/lib/server/api";
import { readSearchParams, type PageSearchParams } from "@/lib/server/search-params";
import { DEFAULT_ORDER_FILTERS, ordersListEndpoint, type OrdersView } from "@/lib/orders/list";
import { OrdersListPage, type OrdersResponse } from "./OrdersListPage";

/** A sales-history view rendered on the server with its first page of bills (page 1, 10 rows, default filters). */
export async function OrdersListServer({ view, searchParams }: { view: OrdersView; searchParams: PageSearchParams }) {
  const search = (await readSearchParams(searchParams)).get("search") || "";
  const served = await serverGet<OrdersResponse>(GET, ordersListEndpoint(view, 1, 10, { ...DEFAULT_ORDER_FILTERS, search }));
  return <OrdersListPage view={view} served={served} />;
}
