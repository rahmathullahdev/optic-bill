"use client";

import { useMemo, useState } from "react";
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
import { ProductPriceFixList } from "@/components/purchases/ProductPriceFixList";
import { PendingChallanList } from "@/components/purchases/PendingChallanList";
import { isPendingChallan } from "@/lib/purchases/challan";
import { PurchaseAdjustmentList } from "@/components/purchases/PurchaseAdjustmentList";
import { PendingPurchaseList } from "@/components/purchases/PendingPurchaseList";
import type { ApiCategory } from "@/services/category.service";
import { toast } from "sonner";

export default function PurchasesExceptionsPage() {
  const { data: productsRes, refetch: refetchProducts } = useFetch<{ success: boolean; data: any[] }>("/products");
  const { data: purchasesRes, refetch: refetchPurchases } = useFetch<{ success: boolean; data: any[] }>("/purchases");
  const { data: vendorsRes } = useFetch<{ success: boolean; data: any[] }>("/vendors");
  const { data: returnsRes } = useFetch<{ success: boolean; data: any[] }>("/purchase-returns");
  const { data: categoriesRes } = useFetch<{ success: boolean; data: ApiCategory[] }>("/categories");

  const [fixedIds, setFixedIds] = useState<Set<string>>(new Set());
  const markFixed = (id: string) => { setFixedIds((s) => new Set(s).add(id)); refetchProducts(); };
  const activeProducts = (productsRes?.data || []).filter((p: any) => p.isActive !== false && !fixedIds.has(p.id));
  const missingCostProducts = activeProducts.filter((p: any) => !p.costPrice || Number(p.costPrice) <= 0);
  const missingSellingProducts = activeProducts.filter((p: any) => !(Number(p.sellingPrice) > 0));
  const purchases = useMemo(() => purchasesRes?.data || [], [purchasesRes]);
  const pendingChallans = useMemo(() => purchases.filter(isPendingChallan), [purchases]);
  const stock = useMemo(() => ({ purchases, returns: returnsRes?.data || [], products: productsRes?.data || [] }), [purchases, returnsRes, productsRes]);
  const pendingPurchases = purchases.filter((p: any) => String(p.status || "").toUpperCase() === "DRAFT");
  const vendorNameMap = Object.fromEntries((vendorsRes?.data || []).map((v: any) => [String(v.id), v.name || v.companyName || String(v.id)]));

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
    <PageContainer title="Exceptions & Adjustments" description="Pending purchases, pending challans, items missing a price, and post-bill financial adjustments.">
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Pending Purchases</CardTitle>
            <CardDescription>Bills started but not yet received into stock. Resume to finish, or discard. <Link href="/reports?tab=registers&list=sold-before-bought" className="text-primary hover:underline">See items sold before they were bought</Link></CardDescription>
          </CardHeader>
          <CardContent>
            <PendingPurchaseList purchases={pendingPurchases} vendorNameMap={vendorNameMap} onUpdated={refetchPurchases} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pending Challans</CardTitle>
            <CardDescription>Goods received on a delivery challan; the supplier&apos;s tax invoice is still to come.</CardDescription>
          </CardHeader>
          <CardContent>
            <PendingChallanList purchases={pendingChallans} stock={stock} categories={categoriesRes?.data || []} vendorNameMap={vendorNameMap} onUpdated={refetchPurchases} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Missing Selling Prices</CardTitle>
            <CardDescription>Items that cannot be billed until a retail price is set.</CardDescription>
          </CardHeader>
          <CardContent>
            <ProductPriceFixList
              products={missingSellingProducts}
              field="sellingPrice"
              idPrefix="missing-selling"
              emptyText="Every active product has a selling price."
              onFixed={markFixed}
              searchable
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Missing Purchase Prices</CardTitle>
            <CardDescription>Items received into inventory without a defined cost. <Link href="/reports?tab=registers&list=sold-without-cost" className="text-primary hover:underline">See the bills they were sold on</Link></CardDescription>
          </CardHeader>
          <CardContent>
            <ProductPriceFixList
              products={missingCostProducts}
              field="costPrice"
              idPrefix="missing-cost"
              emptyText="No items are currently missing purchase prices."
              onFixed={markFixed}
              searchable
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Financial Adjustments</CardTitle>
            <CardDescription>Log freight, fitting charges, or vendor rebates post-bill.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Button onClick={() => setIsAdjustmentOpen(true)} disabled={purchases.length === 0}>Add New Adjustment</Button>
              <Button variant="outline" asChild><Link href="/reports?tab=registers&list=purchase-adjustments">Full list with dates and Excel</Link></Button>
            </div>
            <PurchaseAdjustmentList purchases={purchases} vendorNameMap={vendorNameMap} />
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
