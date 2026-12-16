import { ApiInvoice } from "@/types/order";
import { OrderStatusBadge } from "../OrderStatusBadge";
import { PaymentStatusBadge } from "../PaymentStatusBadge";
import { isOrder } from "@/lib/invoices/stage";
import { CalendarIcon, FileTextIcon } from "lucide-react";

export function OrderHeader({ invoice }: { invoice: ApiInvoice }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card p-6 rounded-lg border border-border shadow-sm">
      <div>
        <div className="flex items-center gap-3 mb-2">
          <FileTextIcon className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">{invoice.invoiceNumber}</h1>
          {isOrder(invoice) && <span className="text-xs font-semibold uppercase tracking-wide rounded-full px-2 py-0.5 bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300" data-testid="order-stage-badge">Order, not billed</span>}
          <OrderStatusBadge status={invoice.status || "COMPLETED"} />
          <PaymentStatusBadge status={invoice.paymentStatus} />
          {Number(invoice.returnedAmount) > 0 && (
            <span className="text-xs font-semibold uppercase tracking-wide rounded-full px-2 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" data-testid="order-returned-badge">
              {Number(invoice.returnedAmount) >= invoice.grandTotal ? "Returned" : "Partly returned"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <CalendarIcon className="h-4 w-4" />
            <span>Created: {new Date(invoice.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>
          </div>
          {invoice.saleStage === "SALE" && invoice.orderNumber && <span>Order {invoice.orderNumber}</span>}
          {invoice.dueDate && (
            <div className="flex items-center gap-1.5">
              <CalendarIcon className="h-4 w-4" />
              <span>Due: {new Date(invoice.dueDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
