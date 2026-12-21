import { OrdersListServer } from "@/components/orders/OrdersListServer";
import type { PageSearchParams } from "@/lib/server/search-params";

/** Orders still owed money or still to be delivered (the reference ERP's "Pending Orders"). */
export default function PendingOrdersPage({ searchParams }: { searchParams: PageSearchParams }) {
  return <OrdersListServer view="pending" searchParams={searchParams} />;
}
