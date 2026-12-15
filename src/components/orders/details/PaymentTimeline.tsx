import { ApiPayment } from "@/types/order";
import { formatCurrency } from "@/lib/utils";
import { CheckCircle2Icon, CreditCardIcon, LandmarkIcon, BanknoteIcon, QrCodeIcon } from "lucide-react";

export function PaymentTimeline({ payments }: { payments?: ApiPayment[] }) {
  if (!payments || payments.length === 0) {
    return (
      <div className="bg-card p-6 rounded-lg border border-border shadow-sm">
        <h2 className="text-lg font-semibold mb-4 text-foreground border-b border-border pb-2">Payment History</h2>
        <p className="text-muted-foreground italic text-center py-4">No payments recorded yet.</p>
      </div>
    );
  }

  const getMethodIcon = (method: string) => {
    switch (method) {
      case "CARD": return <CreditCardIcon className="h-4 w-4" />;
      case "BANK_TRANSFER": return <LandmarkIcon className="h-4 w-4" />;
      case "UPI": return <QrCodeIcon className="h-4 w-4" />;
      default: return <BanknoteIcon className="h-4 w-4" />;
    }
  };

  return (
    <div className="bg-card p-6 rounded-lg border border-border shadow-sm">
      <h2 className="text-lg font-semibold mb-6 text-foreground border-b border-border pb-2">Payment History</h2>
      
      <div className="relative pl-6 border-l-2 border-border space-y-6">
        {payments.map((payment, index) => (
          <div key={payment.id || index} className="relative">
            <div className="absolute -left-[35px] bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 rounded-full p-1 border-4 border-card">
              <CheckCircle2Icon className="h-4 w-4" />
            </div>
            
            <div className="bg-muted/50 rounded-lg p-4 border border-border">
              <div className="flex justify-between items-start mb-2">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-card rounded-md shadow-sm border border-border text-muted-foreground">
                    {getMethodIcon(payment.paymentMethod)}
                  </div>
                  <div>
                    <p className="font-medium text-foreground">{payment.paymentMethod}</p>
                    {payment.createdAt && (
                      <p className="text-xs text-muted-foreground">
                        {new Date(payment.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: 'numeric' })}
                      </p>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-bold text-foreground">{formatCurrency(payment.amount)}</p>
                </div>
              </div>
              
              {payment.referenceNumber && (
                <div className="mt-2 text-sm text-muted-foreground bg-card p-2 rounded border border-border flex items-center gap-2">
                  <span className="text-muted-foreground/75 font-medium">Ref:</span>
                  <span className="font-mono text-foreground">{payment.referenceNumber}</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
