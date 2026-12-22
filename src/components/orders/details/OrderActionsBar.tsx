"use client";

import { ApiInvoice } from "@/types/order";
import { Button } from "@/components/ui/button";
import { 
  Printer, 
  Download, 
  Edit, 
  CheckCircle, 
  XCircle, 
  Copy,
  MoreHorizontal,
  FileCheck
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RecordLink } from "@/components/shared/RecordLink";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { isOrder } from "@/lib/invoices/stage";
import { OrderService } from "@/services/order.service";
import { useAuth } from "@/lib/auth-context";

export function OrderActionsBar({ invoice, onRecordPayment, onVoided }: { invoice: ApiInvoice; onRecordPayment: () => void; /** The voided bill, as the server answered; without it the page reloads. */ onVoided?: (voided: ApiInvoice) => void }) {
  const router = useRouter();
  const { user } = useAuth();
  
  const handlePrint = () => {
    window.print();
  };

  const handleVoid = async () => {
    if (!window.confirm("Are you sure you want to void this invoice? This will restore inventory and mark payments as refunded.")) return;
    
    try {
      const voided = await OrderService.voidOrder(invoice.id);
      toast.success("Invoice voided successfully");
      if (onVoided) onVoided(voided);
      else window.location.reload();
    } catch (err: any) {
      toast.error(err.data?.message || err.message || "Failed to void invoice");
    }
  };

  const handleConfirm = async () => {
    if (!window.confirm(`Confirm the sale of ${invoice.invoiceNumber}? It gets a bill number dated today.`)) return;
    try {
      const sale = await OrderService.confirmSale(invoice.id);
      toast.success(`Bill ${sale.invoiceNumber} made from order ${sale.orderNumber}`);
      window.location.reload();
    } catch (err: any) {
      toast.error(err.data?.message || err.message || "Could not confirm the sale");
    }
  };

  const handleDuplicate = () => {
    const rawLines = invoice.lines || (invoice as any).items || [];
    const lineItems = rawLines.map((line: any) => ({
      product: {
        id: line.productId,
        name: line.productName || line.name || `Item ${line.productId}`,
        sku: line.productSku || line.sku || "",
        sellingPrice: line.unitPrice || line.price || 0,
        gstPercent: line.gstPercent || 0,
        ...(line.saleUnit === "BOX" ? { boxPrice: line.unitPrice, piecesPerBox: line.unitFactor } : {}),
        ...(line.powers ? { powerStock: line.powers } : {})
      },
      quantity: line.quantity,
      saleUnit: line.saleUnit,
      powers: line.powers
    }));

    localStorage.setItem("order_cart_draft", JSON.stringify({
      customerId: invoice.customerId,
      lineItems,
      paymentMethod: "CASH",
      amountPaid: 0,
      referenceNumber: ""
    }));
    
    router.push(invoice.customerId ? `/orders/create?customerId=${invoice.customerId}` : '/orders/create');
  };

  const isVoided = invoice.status === 'REFUNDED' || (invoice.notes && invoice.notes.includes('[VOIDED]'));

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      
      {!isVoided && invoice.status !== "CANCELLED" && (
        <Button variant="outline" asChild>
          <RecordLink href={`/orders/${invoice.id}/edit`}>
            <Edit className="mr-2 h-4 w-4" /> Edit
          </RecordLink>
        </Button>
      )}

      {isOrder(invoice) && !isVoided && !["VOID", "CANCELLED"].includes(String(invoice.status)) && (
        <Button id="confirm-sale" variant="outline" onClick={handleConfirm}>
          <FileCheck className="mr-2 h-4 w-4" /> Confirm Sale
        </Button>
      )}

      {!isVoided && invoice.paymentStatus !== "PAID" && invoice.status !== "CANCELLED" && (
        <Button onClick={onRecordPayment} className="bg-emerald-600 hover:bg-emerald-700 text-white">
          <CheckCircle className="mr-2 h-4 w-4" /> Record Payment
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={handleDuplicate}>
            <Copy className="mr-2 h-4 w-4" /> Duplicate Invoice
          </DropdownMenuItem>
          
          {user?.role === "ADMIN" && !isVoided && invoice.status !== "CANCELLED" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleVoid} className="text-red-600 focus:text-red-700">
                <XCircle className="mr-2 h-4 w-4" /> Void Invoice
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
