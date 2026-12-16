import { OrdersListPage } from "@/components/orders/OrdersListPage";

/** Orders still owed money or still to be delivered (the reference ERP's "Pending Orders"). */
export default function PendingOrdersPage() {
  return <OrdersListPage view="pending" />;
}
