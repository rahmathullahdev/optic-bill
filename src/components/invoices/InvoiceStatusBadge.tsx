import { Badge } from "@/components/ui/badge";
import { InvoiceStatus, PaymentStatus } from "@/types/invoice";

interface InvoiceStatusBadgeProps {
  status?: InvoiceStatus;
  paymentStatus?: PaymentStatus;
  type: "invoice" | "payment";
}

export function InvoiceStatusBadge({ status, paymentStatus, type }: InvoiceStatusBadgeProps) {
  if (type === "invoice" && status) {
    switch (status) {
      case "COMPLETED":
        return <Badge variant="secondary" className="bg-green-500/15 text-green-700 dark:text-green-400 hover:bg-green-500/20">Completed</Badge>;
      case "DRAFT":
        return <Badge variant="secondary" className="bg-muted text-muted-foreground hover:bg-muted">Draft</Badge>;
      case "CANCELLED":
        return <Badge variant="secondary" className="bg-red-500/15 text-red-700 dark:text-red-400 hover:bg-red-500/20">Cancelled</Badge>;
      default:
        return null;
    }
  }

  if (type === "payment" && paymentStatus) {
    switch (paymentStatus) {
      case "PAID":
        return <Badge variant="secondary" className="bg-blue-100 text-blue-800 hover:bg-blue-100">Paid</Badge>;
      case "PARTIAL":
        return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">Partial</Badge>;
      case "PENDING":
        return <Badge variant="secondary" className="bg-orange-100 text-orange-800 hover:bg-orange-100">Pending</Badge>;
      default:
        return null;
    }
  }

  return null;
}
