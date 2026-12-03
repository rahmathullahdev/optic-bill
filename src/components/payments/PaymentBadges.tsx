import { Badge } from "@/components/ui/badge";
import { PaymentMethod, PaymentStatus } from "@/types/payment";
import { Banknote, CreditCard, Smartphone, Landmark } from "lucide-react";

export function PaymentMethodBadge({ method }: { method: PaymentMethod }) {
  switch (method) {
    case "CASH":
      return <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"><Banknote className="mr-1 h-3 w-3" /> Cash</Badge>;
    case "CARD":
      return <Badge variant="outline" className="bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20"><CreditCard className="mr-1 h-3 w-3" /> Card</Badge>;
    case "UPI":
      return <Badge variant="outline" className="bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20"><Smartphone className="mr-1 h-3 w-3" /> UPI</Badge>;
    case "BANK_TRANSFER":
      return <Badge variant="outline" className="bg-muted text-muted-foreground border-border"><Landmark className="mr-1 h-3 w-3" /> Bank Transfer</Badge>;
    default:
      return null;
  }
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  switch (status) {
    case "COMPLETED":
      return <Badge className="bg-green-500/15 text-green-700 dark:text-green-400 hover:bg-green-500/20 border-transparent">Completed</Badge>;
    case "PENDING":
      return <Badge variant="secondary" className="bg-orange-500/15 text-orange-700 dark:text-orange-400 hover:bg-orange-500/20 border-transparent">Pending</Badge>;
    case "FAILED":
      return <Badge variant="destructive">Failed</Badge>;
    case "REFUNDED":
      return <Badge variant="outline">Refunded</Badge>;
    default:
      return null;
  }
}
