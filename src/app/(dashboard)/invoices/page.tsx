import { OrdersListServer } from "@/components/orders/OrdersListServer";
import type { PageSearchParams } from "@/lib/server/search-params";

/** Invoices: the settled (fully paid) bills, as a tab of the sales history. */
export default function InvoicesPage({ searchParams }: { searchParams: PageSearchParams }) {
  return <OrdersListServer view="invoices" searchParams={searchParams} />;
}
