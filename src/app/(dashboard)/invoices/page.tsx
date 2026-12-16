import { OrdersListPage } from "@/components/orders/OrdersListPage";

/** Invoices: the settled (fully paid) bills, as a tab of the sales history. */
export default function InvoicesPage() {
  return <OrdersListPage view="invoices" />;
}
