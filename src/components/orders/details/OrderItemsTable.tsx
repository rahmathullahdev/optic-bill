import { ApiInvoiceLine } from "@/types/order";
import { formatCurrency } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PackageIcon } from "lucide-react";
import Link from "next/link";
import { powerSnapshotLines } from "@/lib/prescriptions/power";

interface OrderItemsTableProps {
  lines: ApiInvoiceLine[];
}

export function OrderItemsTable({ lines }: OrderItemsTableProps) {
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
                
                return (
                  <TableRow key={line.id}>
                    <TableCell>
                      <div className="font-medium text-foreground">{productName}</div>
                      {sku && <div className="text-xs text-muted-foreground mt-1">SKU: {sku}</div>}
                      {line.rxPower && (
                        <div className="text-xs text-muted-foreground mt-1 space-y-0.5" data-testid="line-rx-power">
                          <div>
                            Rx{" "}
                            {line.prescriptionId ? (
                              <Link href={`/prescriptions/${line.prescriptionId}`} className="text-primary hover:underline">
                                {line.prescriptionNumber || `#${line.prescriptionId}`}
                              </Link>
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
