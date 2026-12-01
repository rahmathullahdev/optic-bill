import { TransactionTypeBadge } from "./TransactionTypeBadge";
import { ArrowUpRight, ArrowDownRight, RefreshCw, FileEdit } from "lucide-react";

export function ActivityTimeline({ transactions = [] as any[] }: { transactions?: any[] }) {
  const items = (transactions || []).slice(0, 5);
  const getIcon = (type: string) => {
    switch(type) {
      case "PURCHASE": case "ADJUSTMENT_ADD": case "RETURN": return <ArrowUpRight className="h-4 w-4 text-blue-600" />;
      case "SALE": case "ADJUSTMENT_SUBTRACT": return <ArrowDownRight className="h-4 w-4 text-green-600" />;
      case "ADJUSTMENT": return <FileEdit className="h-4 w-4 text-orange-600" />;
      default: return <RefreshCw className="h-4 w-4 text-purple-600" />;
    }
  };
  return (
    <div className="bg-card rounded-lg border border-border shadow-sm p-6">
      <h3 className="font-medium text-foreground mb-6">Recent Stock Activity</h3>
      <div className="space-y-6">
        {items.length === 0 ? <p className="text-sm text-muted-foreground">No recent inventory activity.</p> : items.map((txn, index) => (
          <div key={txn.id || index} className="relative flex gap-4">
            {index !== items.length - 1 && <div className="absolute left-4 top-10 bottom-[-24px] w-px bg-border" />}
            <div className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted border border-border">{getIcon(txn.type || txn.movementType)}</div>
            <div className="flex flex-col flex-1 pb-1">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-foreground">{txn.productName || txn.product?.name || "Product"}</p>
                <TransactionTypeBadge type={txn.type || txn.movementType || 'ADJUSTMENT'} />
              </div>
              <div className="flex items-center justify-between mt-1">
                <p className="text-sm text-muted-foreground">{Number(txn.quantity ?? txn.quantityChange ?? 0) > 0 ? "+" : ""}{Number(txn.quantity ?? txn.quantityChange ?? 0)} units {txn.referenceId ? `(Ref: ${txn.referenceId})` : ""}</p>
                <span className="text-xs text-muted-foreground">{new Date(txn.date || txn.createdAt || txn.movementDate || 0).toLocaleDateString()}</span>
              </div>
              {txn.notes && <p className="text-xs text-muted-foreground mt-2 bg-muted/50 p-2 rounded">{txn.notes}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
