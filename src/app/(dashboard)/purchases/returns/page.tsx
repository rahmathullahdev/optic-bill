"use client";

import { useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/shared/EmptyState";
import { Undo2, Plus } from "lucide-react";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { NewReturnDialog, ReturnBill } from "@/components/returns/NewReturnDialog";
import { ReturnsTable, ReturnRow } from "@/components/returns/ReturnsTable";
import { buildReturnableLines, purchaseItemsToLines } from "@/lib/returns/lines";

interface PurchaseBill extends ReturnBill {
  items: any[];
  taxRule?: string;
}

export default function PurchaseReturnsPage() {
  const [open, setOpen] = useState(false);
  const { data, isLoading, error, refetch } = useFetch<{ success: boolean; data: any[] }>("/purchase-returns");
  const returns = data?.data || [];

  const rows: ReturnRow[] = returns.map((r: any) => ({
    id: r.id,
    returnNumber: r.returnNumber || "—",
    billLabel: r.billNumber || r.purchaseOrderNumber || "—",
    partyLabel: r.vendorName || "—",
    date: r.createdAt,
    reason: r.reason,
    items: (Array.isArray(r.items) ? r.items : []).map((i: any) => ({ name: i.productName || i.productId, quantity: Number(i.quantity) || 0, amount: Number(i.amount) || 0 })),
    amount: Number(r.returnAmount) || 0,
    extra: r.debitNoteNumber,
    notes: r.notes,
  }));

  const loadBills = async (search: string): Promise<PurchaseBill[]> => {
    const res = await fetchClient<{ success: boolean; data: any[] }>(`/purchases?status=COMPLETED${search ? `&search=${encodeURIComponent(search)}` : ""}`);
    return (res.data || []).slice(0, 30).map((p: any) => ({
      id: String(p.id),
      items: p.items || [],
      taxRule: p.taxRule,
      title: p.billNumber ? `${p.billNumber} (${p.purchaseOrderNumber || ""})` : p.purchaseOrderNumber || p.id,
      subtitle: [p.vendorName, new Date(p.purchaseDate || p.createdAt).toLocaleDateString()].filter(Boolean).join(" · "),
      amount: Number(p.netAmount ?? p.totalAmount) || 0,
    }));
  };

  const loadLines = async (bill: PurchaseBill) => {
    const prior = await fetchClient<{ success: boolean; data: any[] }>(`/purchase-returns?purchaseId=${encodeURIComponent(bill.id)}`);
    return buildReturnableLines(purchaseItemsToLines(bill.items, bill.taxRule as any), prior.data || []);
  };

  return (
    <PageContainer
      title="Purchase Returns"
      description="Send goods back to a supplier against a purchase bill. Stock is reduced and the supplier balance adjusted."
      action={
        <Button onClick={() => setOpen(true)} id="purchase-return-new">
          <Plus className="mr-2 h-4 w-4" />
          New Return
        </Button>
      }
    >
      {isLoading ? (
        <div className="text-muted-foreground text-sm py-8 text-center">Loading returns…</div>
      ) : error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20">Failed to load returns.</div>
      ) : rows.length === 0 ? (
        <EmptyState title="No purchase returns yet" description="Goods returned to suppliers will be listed here." actionLabel="New Return" onAction={() => setOpen(true)} icon={Undo2} />
      ) : (
        <ReturnsTable rows={rows} billHeader="Purchase Bill" partyHeader="Supplier" extraHeader="Debit Note" />
      )}

      <NewReturnDialog<PurchaseBill>
        open={open}
        onOpenChange={setOpen}
        idPrefix="purchase-return"
        title="New purchase return"
        description="Pick the supplier bill and tick the items being sent back."
        billLabel="Purchase bill"
        billPlaceholder="Search bill number, PO number or supplier"
        valueLabel="Bought at"
        loadBills={loadBills}
        loadLines={loadLines}
        extraFields={(values, set) => (
          <div className="space-y-1.5">
            <Label htmlFor="purchase-return-debit">Debit note no. (optional)</Label>
            <Input id="purchase-return-debit" value={values.debitNoteNumber || ""} onChange={(e) => set("debitNoteNumber", e.target.value)} placeholder="Supplier's debit / credit note" />
          </div>
        )}
        submit={async (bill, items, extra, reason, notes) => {
          await fetchClient("/purchase-returns", {
            method: "POST",
            data: { purchaseId: bill.id, items, reason, notes, debitNoteNumber: extra.debitNoteNumber || "" },
          });
        }}
        onSaved={refetch}
      />
    </PageContainer>
  );
}
