import { redirect } from "next/navigation";

export default function PendingPaymentsPage() {
  redirect("/orders/pending");
}
