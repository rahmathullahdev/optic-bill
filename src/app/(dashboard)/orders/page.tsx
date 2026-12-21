import { OrdersListServer } from "@/components/orders/OrdersListServer";
import type { PageSearchParams } from "@/lib/server/search-params";

export default function OrdersListingPage({ searchParams }: { searchParams: PageSearchParams }) {
  return <OrdersListServer view="all" searchParams={searchParams} />;
}
