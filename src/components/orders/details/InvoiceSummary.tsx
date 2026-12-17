import { ApiInvoice } from "@/types/order";
import { formatCurrency } from "@/lib/utils";
import { invoiceBalance } from "@/lib/billing";

export function InvoiceSummary({ invoice }: { invoice: ApiInvoice }) {
  const returned = Number(invoice.returnedAmount) || 0;
  const refunded = Number(invoice.refundedAmount) || 0;
  const balanceDue = invoiceBalance(invoice);
  const inv = invoice as ApiInvoice & Record<string, any>;
  // Breakdown rows, only the ones that are non-zero on this invoice.
  const points = Number(inv.loyaltyPointsRedeemed) || 0;
  const pointsOff = Number(inv.loyaltyDiscountAmount) || 0;
  const parts: { label: string; amount: number }[] = [
    { label: "Item discounts", amount: Number(inv.lineDiscountAmount) || 0 },
    { label: "Combo offer", amount: Number(inv.comboDiscountAmount) || 0 },
    { label: inv.offerName ? `Offer: ${inv.offerName}` : "Offer", amount: Number(inv.offerDiscountAmount) || 0 },
    { label: inv.couponCode ? `Coupon ${inv.couponCode}` : "Coupon", amount: Number(inv.couponDiscountAmount) || 0 },
    { label: "Cart discount", amount: Number(inv.cartDiscountAmount) || 0 },
    { label: `${points} loyalty points${pointsOff < points * (Number(inv.loyaltyRate?.value) || 0) ? " (before GST)" : ""}`, amount: pointsOff },
  ].filter((p) => p.amount > 0);
  const roundOff = Number(inv.roundOff) || 0;

  return (
    <div className="bg-card p-6 rounded-lg border border-border shadow-sm">
      <h2 className="text-lg font-semibold mb-4 text-foreground border-b border-border pb-2">Financial Summary</h2>
      
      <div className="space-y-3">
        <div className="flex justify-between text-muted-foreground">
          <span>Subtotal</span>
          <span>{formatCurrency(invoice.subtotal)}</span>
        </div>
        
        {parts.length > 0 ? (
          parts.map((p) => (
            <div key={p.label} className="flex justify-between text-emerald-600 dark:text-emerald-400">
              <span>{p.label}</span>
              <span>-{formatCurrency(p.amount)}</span>
            </div>
          ))
        ) : invoice.discountTotal > 0 ? (
          <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
            <span>Discount</span>
            <span>-{formatCurrency(invoice.discountTotal)}</span>
          </div>
        ) : null}
        
        <div className="flex justify-between text-muted-foreground">
          <span>Tax</span>
          <span>{formatCurrency(invoice.taxTotal)}</span>
        </div>

        {roundOff !== 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>Round off</span>
            <span>{roundOff > 0 ? "+" : "-"}{formatCurrency(Math.abs(roundOff))}</span>
          </div>
        )}
        
        <div className="border-t border-border pt-3 mt-3">
          <div className="flex justify-between items-center">
            <span className="font-semibold text-foreground">Grand Total</span>
            <span className="text-lg font-bold text-foreground">{formatCurrency(invoice.grandTotal)}</span>
          </div>
        </div>
        
        {returned > 0 && (
          <div className="flex justify-between text-amber-700 dark:text-amber-400" data-testid="summary-returned">
            <span>Returned goods</span>
            <span>-{formatCurrency(returned)}</span>
          </div>
        )}

        <div className="flex justify-between text-muted-foreground pt-2">
          <span>Amount Paid</span>
          <span>{formatCurrency(invoice.amountPaid)}</span>
        </div>
        {refunded > 0 && (
          <div className="flex justify-between text-muted-foreground" data-testid="summary-refunded">
            <span>Refunded</span>
            <span>-{formatCurrency(refunded)}</span>
          </div>
        )}
        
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
