import { ApiInvoiceLine } from "@/types/order";
import { formatCurrency } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PackageIcon } from "lucide-react";
import { RecordLink } from "@/components/shared/RecordLink";
import { lineDetails } from "@/lib/invoices/line-detail";
import { powerSnapshotLines } from "@/lib/prescriptions/power";

interface OrderItemsTableProps {
  lines: ApiInvoiceLine[];
  /** Quantity already returned per product id (sales returns). */
  returnedByProduct?: Record<string, number>;
}

export function OrderItemsTable({ lines, returnedByProduct = {} }: OrderItemsTableProps) {
  // Earlier returns are attributed to the first lines of the same product.
  const left = { ...returnedByProduct };
  return (
    <div className="bg-card rounded-lg border border-border shadow-sm overflow-hidden">
      <div className="p-4 border-b border-border bg-muted/50">
        <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
          <PackageIcon className="h-5 w-5" />
          Order Items
        </h2>
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="w-[40%]">Product</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead className="text-right">Unit Price</TableHead>
              <TableHead className="text-right">Discount</TableHead>
              <TableHead className="text-right">Tax</TableHead>
              <TableHead className="text-right font-semibold">Line Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(!lines || lines.length === 0) ? (
              <TableRow>
                <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                  No items found in this order.
                </TableCell>
              </TableRow>
            ) : (
              lines.map((line) => {
                const productName = line.productName || `Product ID: ${line.productId}`;
                const sku = line.productSku;
                const returned = Math.min(Number(line.quantity) || 0, left[String(line.productId)] || 0);
                if (returned > 0) left[String(line.productId)] -= returned;
                const fullyReturned = returned > 0 && returned >= (Number(line.quantity) || 0);
                
                return (
                  <TableRow key={line.id} className={fullyReturned ? "opacity-60" : undefined}>
                    <TableCell>
                      <div className="font-medium text-foreground flex flex-wrap items-center gap-2">
                        <span className={fullyReturned ? "line-through" : undefined}>{productName}</span>
                        {returned > 0 && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide rounded px-1.5 py-0.5 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" data-testid="line-returned">
                            Returned{returned < (Number(line.quantity) || 0) ? ` ×${returned}` : ""}
                          </span>
                        )}
                      </div>
                      {sku && <div className="text-xs text-muted-foreground mt-1">SKU: {sku}</div>}
                      {lineDetails(line).map((d) => <div key={d} className="text-xs text-muted-foreground mt-1" data-testid="line-detail">{d}</div>)}
                      {line.rxPower && (
                        <div className="text-xs text-muted-foreground mt-1 space-y-0.5" data-testid="line-rx-power">
                          <div>
                            Rx{" "}
                            {line.prescriptionId ? (
                              <RecordLink href={`/prescriptions/${line.prescriptionId}`} className="text-primary hover:underline">
                                {line.prescriptionNumber || `#${line.prescriptionId}`}
                              </RecordLink>
                            ) : line.prescriptionNumber}
                            {line.rxPower.patientName ? ` · ${line.rxPower.patientName}` : ""}
                          </div>
                          {powerSnapshotLines(line.rxPower).map((t) => <div key={t}>{t}</div>)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right">{line.quantity}</TableCell>
                    <TableCell className="text-right">{formatCurrency(line.unitPrice)}</TableCell>
                    <TableCell className="text-right text-muted-foreground">-</TableCell>
                    <TableCell className="text-right text-muted-foreground">-</TableCell>
                    <TableCell className="text-right font-medium text-foreground">
                      {formatCurrency(line.subtotal)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
