import { ApiInvoice } from "@/types/order";
import { formatCurrency } from "@/lib/utils";

export function InvoiceSummary({ invoice }: { invoice: ApiInvoice }) {
  const balanceDue = invoice.grandTotal - invoice.amountPaid;

  return (
    <div className="bg-card p-6 rounded-lg border border-border shadow-sm">
      <h2 className="text-lg font-semibold mb-4 text-foreground border-b border-border pb-2">Financial Summary</h2>
      
      <div className="space-y-3">
        <div className="flex justify-between text-muted-foreground">
          <span>Subtotal</span>
          <span>{formatCurrency(invoice.subtotal)}</span>
        </div>
        
        {invoice.discountTotal > 0 && (
          <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
            <span>Discount</span>
            <span>-{formatCurrency(invoice.discountTotal)}</span>
          </div>
        )}
        
        <div className="flex justify-between text-muted-foreground">
          <span>Tax</span>
          <span>{formatCurrency(invoice.taxTotal)}</span>
        </div>
        
        <div className="border-t border-border pt-3 mt-3">
          <div className="flex justify-between items-center">
            <span className="font-semibold text-foreground">Grand Total</span>
            <span className="text-lg font-bold text-foreground">{formatCurrency(invoice.grandTotal)}</span>
          </div>
        </div>
        
        <div className="flex justify-between text-muted-foreground pt-2">
          <span>Amount Paid</span>
          <span>{formatCurrency(invoice.amountPaid)}</span>
        </div>
        
        <div className="bg-muted/50 p-3 rounded-md mt-4 border border-border">
          <div className="flex justify-between items-center">
            <span className="font-semibold text-foreground">Balance Due</span>
            <span className={`text-lg font-bold ${balanceDue > 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
              {formatCurrency(balanceDue)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
