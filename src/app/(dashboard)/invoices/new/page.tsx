import { redirect } from "next/navigation";

/** Bills are made on the New Invoice screen; this old address leads there. */
export default function CreateInvoicePage() {
  redirect("/orders/create");
}
