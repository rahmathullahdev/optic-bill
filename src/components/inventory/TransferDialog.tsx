"use client";

import { useRef } from "react";
import { Printer } from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { TRANSFER_STATUS, transferLineTotals, transferQuantity, type StockTransfer } from "@/lib/inventory/transfers";
import { formatCurrency } from "@/lib/utils";
import type { ApiSettings } from "@/services/settings.service";

const when = (v?: string) => (v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

/** One transfer in full, and its printout: a delivery note, or a GST bill for an inter-branch sale. */
export function TransferDialog({ transfer: t, onClose }: { transfer: StockTransfer | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { data: settings } = useFetch<{ data: ApiSettings }>("/settings");
  const print = useReactToPrint({ contentRef: ref, documentTitle: t?.billNumber || t?.transferNumber || "transfer" });
  const billed = !!t?.billNumber;
  const rule = t?.taxRule || "NONE";
  return (
    <Dialog open={!!t} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{t?.transferNumber}</DialogTitle><DialogDescription>{t ? `${TRANSFER_STATUS[t.status]}. ${t.fromBranchName} to ${t.toBranchName}` : ""}</DialogDescription></DialogHeader>
        {t && (
          <div ref={ref} className="space-y-4 text-sm print:p-8 print:text-black" data-testid="transfer-print">
            <div className="text-center border-b pb-3">
              <div className="text-lg font-bold">{settings?.data?.businessName}</div>
              <div>{billed ? "Inter-branch tax invoice" : "Stock transfer note"}</div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div><div className="text-xs uppercase text-muted-foreground">From</div><div className="font-medium">{t.fromBranchName}</div>{t.fromGstin && <div>GSTIN {t.fromGstin}</div>}</div>
              <div><div className="text-xs uppercase text-muted-foreground">To</div><div className="font-medium">{t.toBranchName}</div>{t.toGstin && <div>GSTIN {t.toGstin}</div>}</div>
              <div>{billed && <div>Bill No {t.billNumber}</div>}<div>Transfer No {t.transferNumber}</div><div>{when(t.createdAt)}{t.createdByName ? `, sent by ${t.createdByName}` : ""}</div></div>
              <div>{t.closedAt && <div>{TRANSFER_STATUS[t.status]} {when(t.closedAt)}{t.closedByName ? `, ${t.closedByName}` : ""}</div>}{t.comment && <div>{t.comment}</div>}</div>
            </div>
            <Table>
              <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Product</TableHead>{billed && <TableHead>HSN</TableHead>}<TableHead className="text-right">Qty</TableHead>{billed && <><TableHead className="text-right">Price</TableHead><TableHead className="text-right">GST</TableHead><TableHead className="text-right">Total</TableHead></>}</TableRow></TableHeader>
              <TableBody>{t.items.map((i, n) => {
                const line = transferLineTotals(i, rule);
                return (
                  <TableRow key={i.productId}>
                    <TableCell>{n + 1}</TableCell>
                    <TableCell>{i.productName}<div className="text-xs text-muted-foreground break-words whitespace-normal">{i.unitBarcodes?.length ? i.unitBarcodes.join(", ") : [i.sku, i.barcode].filter(Boolean).join(" · ")}</div></TableCell>
                    {billed && <TableCell>{i.hsnCode}</TableCell>}
                    <TableCell className="text-right">{i.quantity}</TableCell>
                    {billed && <><TableCell className="text-right">{formatCurrency(i.price || 0)}</TableCell><TableCell className="text-right">{rule === "NONE" ? "—" : `${i.gstPercent || 0}%`}</TableCell><TableCell className="text-right">{formatCurrency(line.total)}</TableCell></>}
                  </TableRow>
                );
              })}</TableBody>
            </Table>
            <div className="ml-auto w-64 space-y-1">
              <div className="flex justify-between"><span>Pieces</span><span>{transferQuantity(t)}</span></div>
              {billed && <>
                <div className="flex justify-between"><span>Taxable value</span><span>{formatCurrency(t.taxableTotal || 0)}</span></div>
                {rule === "GST" && <><div className="flex justify-between"><span>CGST</span><span>{formatCurrency(t.cgst || 0)}</span></div><div className="flex justify-between"><span>SGST</span><span>{formatCurrency(t.sgst || 0)}</span></div></>}
                {rule === "IGST" && <div className="flex justify-between"><span>IGST</span><span>{formatCurrency(t.igst || 0)}</span></div>}
                <div className="flex justify-between border-t pt-1 font-bold"><span>Total</span><span>{formatCurrency(t.totalAmount || 0)}</span></div>
              </>}
            </div>
            <div className="hidden print:flex justify-between pt-16"><span>Sent by</span><span>Received by</span></div>
          </div>
        )}
        <div className="flex justify-end"><Button id="transfer-print-btn" onClick={() => print()}><Printer className="mr-2 h-4 w-4" />Print or save PDF</Button></div>
      </DialogContent>
    </Dialog>
  );
}
