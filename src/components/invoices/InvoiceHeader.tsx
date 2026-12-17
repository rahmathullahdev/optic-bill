"use client";

import { ReactNode, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";
import { Invoice } from "@/types/invoice";
import { Printer, XCircle } from "lucide-react";
import { fetchClient } from "@/lib/api-client";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";

interface InvoiceHeaderProps {
  invoice: Invoice;
  onVoided?: () => void;
  children?: ReactNode;
}

export function InvoiceHeader({ invoice, onVoided, children }: InvoiceHeaderProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [cancelling, setCancelling] = useState(false);
  const cancelInvoice = async () => {
    if (!window.confirm("Cancel this invoice? This reverses stock where applicable.")) return;
    setCancelling(true);
    try {
      await fetchClient(`/invoices/${encodeURIComponent(String(invoice.id))}/void`, { method: "POST", data: { reason: "Cancelled from invoice detail" } });
      toast.success("Invoice cancelled");
      onVoided?.();
      router.refresh();
    } catch (error: any) {
      toast.error(error.message || "Failed to cancel invoice");
    } finally { setCancelling(false); }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 p-6 bg-card rounded-lg border border-border shadow-sm print:p-2 print:border-none print:shadow-none print:mb-4 print:bg-transparent">
      <div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <h1 className="text-xl sm:text-2xl print:text-xl font-semibold tracking-tight text-foreground break-words">{invoice.invoiceNumber}</h1>
          <InvoiceStatusBadge type="invoice" status={invoice.status} />
          <InvoiceStatusBadge type="payment" paymentStatus={invoice.paymentStatus} />
        </div>
        <p className="text-sm text-muted-foreground mt-1 print:mt-0">Created on {new Date(invoice.date).toLocaleDateString()}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3 print:hidden">
        {children}
        {invoice.status !== "CANCELLED" && invoice.status !== "VOID" && (
          <>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" />
              Print
            </Button>
            {user?.role === "ADMIN" && (
              <Button variant="destructive" onClick={cancelInvoice} disabled={cancelling}>
                <XCircle className="mr-2 h-4 w-4" />
                {cancelling ? "Cancelling..." : "Cancel"}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
