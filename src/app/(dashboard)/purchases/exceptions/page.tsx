"use client";

import { useState } from "react";
import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { StockPagination } from "@/components/inventory/StockPagination";
import { toast } from "sonner";

export default function PurchasesExceptionsPage() {
  const { data: productsRes } = useFetch<{ success: boolean; data: any[] }>("/products");
  const { data: purchasesRes, refetch: refetchPurchases } = useFetch<{ success: boolean; data: any[] }>("/purchases");

  const missingCostProducts = (productsRes?.data || []).filter((p: any) => !p.costPrice || Number(p.costPrice) <= 0);
  const [missingPage, setMissingPage] = useState(1);
  const [missingPageSize, setMissingPageSize] = useState(10);
  const missingTotalPages = Math.max(1, Math.ceil(missingCostProducts.length / missingPageSize));
  const safeMissingPage = Math.min(missingPage, missingTotalPages);
  const paginatedMissingCost = missingCostProducts.slice((safeMissingPage - 1) * missingPageSize, safeMissingPage * missingPageSize);
  const purchases = purchasesRes?.data || [];

  const [isAdjustmentOpen, setIsAdjustmentOpen] = useState(false);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState("");
  const [adjustmentType, setAdjustmentType] = useState("FREIGHT");
  const [amountRupees, setAmountRupees] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSaveAdjustment = async () => {
    if (!selectedPurchaseId) {
      toast.error("Please select a purchase bill.");
      return;
    }
    const parsedAmount = parseFloat(amountRupees);
    if (Number.isNaN(parsedAmount) || parsedAmount === 0) {
      toast.error("Enter a non-zero adjustment amount.");
      return;
    }

    const signedPaise = Math.round(parsedAmount * 100) * (adjustmentType === "REBATE" ? -1 : 1);
    setIsSubmitting(true);
    try {
      await fetchClient(`/purchases/${encodeURIComponent(selectedPurchaseId)}`, {
        method: "PUT",
        data: {
          adjustment: {
            type: adjustmentType,
            amount: signedPaise,
            notes: notes.trim(),
          },
        },
      });
      toast.success("Purchase adjustment recorded");
      setIsAdjustmentOpen(false);
      setSelectedPurchaseId("");
      setAmountRupees("");
      setNotes("");
      refetchPurchases();
    } catch (error: any) {
      toast.error(error?.message || "Failed to save adjustment");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PageContainer title="Exceptions & Adjustments" description="Handle missing purchase prices and post-bill financials.">
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Missing Purchase Prices</CardTitle>
            <CardDescription>Items received into inventory without a defined cost.</CardDescription>
          </CardHeader>
          <CardContent>
            {missingCostProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg bg-muted/30">
                <p className="text-muted-foreground text-sm text-center mb-4">
                  No items are currently missing purchase prices.
                </p>
                <Button variant="outline" disabled>Review Missing Prices</Button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {missingCostProducts.length} product(s) have missing or zero cost prices:
                </p>
                <div className="divide-y divide-border border rounded-lg">
                  {paginatedMissingCost.map((p: any) => (
                    <div key={p.id} className="flex items-center justify-between px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{p.name}</div>
                        <div className="text-xs text-muted-foreground font-mono">{p.sku}</div>
                      </div>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/products/${p.id}/edit`}>Set Cost</Link>
                      </Button>
                    </div>
                  ))}
                </div>
                {missingCostProducts.length > missingPageSize && (
                  <StockPagination
                    currentPage={safeMissingPage}
                    totalPages={missingTotalPages}
                    pageSize={missingPageSize}
                    totalItems={missingCostProducts.length}
                    onPageChange={setMissingPage}
                    onPageSizeChange={(size) => { setMissingPageSize(size); setMissingPage(1); }}
                  />
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Financial Adjustments</CardTitle>
            <CardDescription>Log freight, fitting charges, or vendor rebates post-bill.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg bg-muted/30">
              <p className="text-muted-foreground text-sm text-center mb-4">
                Add manual adjustments to existing purchase bills to keep accounting accurate.
              </p>
              <Button onClick={() => setIsAdjustmentOpen(true)} disabled={purchases.length === 0}>
                Add New Adjustment
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={isAdjustmentOpen} onOpenChange={setIsAdjustmentOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Record Purchase Adjustment</DialogTitle>
            <DialogDescription>Apply freight, fitting charges, or vendor rebates to an existing purchase bill.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Purchase Bill</Label>
              <Select value={selectedPurchaseId} onValueChange={(v) => setSelectedPurchaseId(v || "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select purchase bill..." />
                </SelectTrigger>
                <SelectContent>
                  {purchases.map((p: any) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {(p.billNumber || p.purchaseOrderNumber || p.id)} — ₹{(Number(p.netAmount ?? p.totalAmount ?? 0) / 100).toFixed(2)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Adjustment Type</Label>
              <Select value={adjustmentType} onValueChange={(v) => setAdjustmentType(v || "FREIGHT")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="FREIGHT">Freight / Shipping Charge (+)</SelectItem>
                  <SelectItem value="FITTING">Fitting / Handling Charge (+)</SelectItem>
                  <SelectItem value="REBATE">Vendor Rebate / Credit (-)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Amount (₹)</Label>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                placeholder="e.g. 250.00"
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Remarks</Label>
              <Input
                placeholder="Optional reference or reason"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAdjustmentOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveAdjustment} disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : "Save Adjustment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
