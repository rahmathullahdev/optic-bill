import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { ApiInvoice } from "@/types/order";
import { Button } from "@/components/ui/button";
import { invoiceBalance } from "@/lib/billing";

interface PaymentSummaryCardProps {
  invoice: ApiInvoice;
  onRecordPayment: (isFull: boolean) => void;
}

export function PaymentSummaryCard({ invoice, onRecordPayment }: PaymentSummaryCardProps) {
  const balanceDue = invoiceBalance(invoice);
  const returned = Number(invoice.returnedAmount) || 0;
  const isPaid = invoice.paymentStatus === "PAID" || balanceDue === 0;

  return (
    <Card className={`gap-4 rounded-lg p-6 shadow-sm ${isPaid ? "border-emerald-200" : ""}`}>
      <CardHeader className="border-b border-border px-0 pb-2">
        <CardTitle className="text-lg font-semibold flex justify-between items-center gap-2">
          <span>Payment Summary</span>
          {isPaid && <span className="text-sm font-semibold text-emerald-600 bg-emerald-100 px-2 py-1 rounded">Settled</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        <div className="flex justify-between items-center text-sm">
          <span className="text-muted-foreground">Invoice Total</span>
          <span className="font-medium">{formatCurrency(invoice.grandTotal)}</span>
        </div>
        {returned > 0 && (
          <div className="flex justify-between items-center text-sm">
            <span className="text-muted-foreground">Returned</span>
            <span className="font-medium text-amber-700">-{formatCurrency(returned)}</span>
          </div>
        )}
        <div className="flex justify-between items-center text-sm">
          <span className="text-muted-foreground">Amount Paid</span>
          <span className="font-medium text-emerald-600">{formatCurrency(invoice.amountPaid)}</span>
        </div>
        <div className="flex justify-between items-center pt-3 border-t">
          <span className="font-semibold text-foreground">Balance Due</span>
          <span className="text-xl font-bold text-primary">{formatCurrency(balanceDue)}</span>
        </div>

        {!isPaid && (
          <div className="pt-4 flex gap-2">
            <Button 
              className="flex-1 bg-emerald-600 hover:bg-emerald-700" 
              onClick={() => onRecordPayment(true)}
            >
              Pay Full
            </Button>
            <Button 
              variant="outline" 
              className="flex-1" 
              onClick={() => onRecordPayment(false)}
            >
              Partial Pay
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
