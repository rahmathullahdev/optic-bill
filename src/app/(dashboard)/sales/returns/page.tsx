"use client";

import { useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/shared/EmptyState";
import { Undo2, Plus } from "lucide-react";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { NewReturnDialog, ReturnBill } from "@/components/returns/NewReturnDialog";
import { ReturnsTable, ReturnRow } from "@/components/returns/ReturnsTable";
import { buildReturnableLines, invoiceItemsToLines, REFUND_METHODS } from "@/lib/returns/lines";

interface InvoiceBill extends ReturnBill {
  invoiceNumber: string;
}

export default function SalesReturnsPage() {
  const [open, setOpen] = useState(false);
  const { data, isLoading, error, refetch } = useFetch<{ success: boolean; data: any[] }>("/sales-returns");
  const returns = data?.data || [];

  const rows: ReturnRow[] = returns.map((r: any) => ({
    id: r.id,
    returnNumber: r.returnNumber || "—",
    billLabel: r.invoiceNumber || r.invoiceId || "—",
    partyLabel: r.customerName || "Walk-in",
    date: r.createdAt,
    reason: r.reason,
    itemCount: Array.isArray(r.items) ? r.items.reduce((s: number, i: any) => s + (Number(i.quantity) || 0), 0) : 0,
    amount: Number(r.refundAmount) || 0,
    extra: REFUND_METHODS.find((m) => m.value === r.refundMethod)?.label || r.refundMethod,
  }));

  const loadBills = async (search: string): Promise<InvoiceBill[]> => {
    const res = await fetchClient<{ success: boolean; data: any[] }>(`/invoices?limit=20&status=all${search ? `&search=${encodeURIComponent(search)}` : ""}`);
    return (res.data || [])
      .filter((inv: any) => inv.status !== "VOID" && inv.status !== "DRAFT")
      .map((inv: any) => ({
        id: String(inv.id),
        invoiceNumber: inv.invoiceNumber,
        title: inv.invoiceNumber || inv.id,
        subtitle: [inv.customerName || "Walk-in", inv.customerPhone, new Date(inv.createdAt || inv.date).toLocaleDateString()].filter(Boolean).join(" · "),
        amount: Number(inv.grandTotal) || 0,
      }));
  };

  const loadLines = async (bill: InvoiceBill) => {
    const [inv, prior] = await Promise.all([
      fetchClient<{ success: boolean; data: any }>(`/invoices/${encodeURIComponent(bill.id)}`),
      fetchClient<{ success: boolean; data: any[] }>(`/sales-returns?invoiceId=${encodeURIComponent(bill.id)}`),
    ]);
    return buildReturnableLines(invoiceItemsToLines(inv.data?.items || inv.data?.lines || []), prior.data || []);
  };

  return (
    <PageContainer
      title="Sales Returns"
      description="Take items back from a customer against an invoice. Stock is restored for tracked items."
      action={
        <Button onClick={() => setOpen(true)} id="sales-return-new">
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
        <EmptyState title="No sales returns yet" description="Returns you record against invoices will be listed here." actionLabel="New Return" onAction={() => setOpen(true)} icon={Undo2} />
      ) : (
        <ReturnsTable rows={rows} billHeader="Invoice" partyHeader="Customer" extraHeader="Refund" />
      )}

      <NewReturnDialog<InvoiceBill>
        open={open}
        onOpenChange={setOpen}
        idPrefix="sales-return"
        title="New sales return"
        description="Pick the invoice, tick the items coming back and how the customer is refunded."
        billLabel="Invoice"
        billPlaceholder="Search invoice number, customer name or phone"
        valueLabel="Sold at"
        loadBills={loadBills}
        loadLines={loadLines}
        extraFields={(values, set) => (
          <div className="space-y-1.5">
            <Label>Refund by</Label>
            <Select value={values.refundMethod || "CASH"} onValueChange={(v) => v && set("refundMethod", v)}>
              <SelectTrigger id="sales-return-refund" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REFUND_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        submit={async (bill, items, extra, reason, notes) => {
          await fetchClient("/sales-returns", {
            method: "POST",
            data: { invoiceId: bill.id, items, reason, notes, refundMethod: extra.refundMethod || "CASH" },
          });
        }}
        onSaved={refetch}
      />
    </PageContainer>
  );
}
