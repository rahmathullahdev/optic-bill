"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Save, Plus, Trash2, Loader2 } from "lucide-react";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { toast } from "sonner";

interface PurchaseItemRow {
  rowId: string;
  productId: string;
  quantity: number;
  unitCostRupees: number;
}

export default function NewPurchasePage() {
  const router = useRouter();
  const { data: vendorsRes, isLoading: vendorsLoading } = useFetch<{ success: boolean; data: any[] }>("/vendors");
  const { data: productsRes } = useFetch<{ success: boolean; data: any[] }>("/products?limit=200");

  const vendors = vendorsRes?.data || [];
  const products = productsRes?.data || [];

  const [vendorId, setVendorId] = useState("");
  const [billNumber, setBillNumber] = useState("");
  const [challanNumber, setChallanNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<PurchaseItemRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        rowId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        productId: "",
        quantity: 1,
        unitCostRupees: 0,
      },
    ]);
  };

  const handleProductChange = (rowId: string, productId: string) => {
    const product = products.find((p: any) => String(p.id) === String(productId));
    setItems((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              productId,
              unitCostRupees: product ? Number(product.costPrice || 0) / 100 : row.unitCostRupees,
            }
          : row
      )
    );
  };

  const handleRemoveItem = (rowId: string) => {
    setItems((prev) => prev.filter((row) => row.rowId !== rowId));
  };

  const totalPaise = items.reduce(
    (sum, item) => sum + Math.round((Number(item.unitCostRupees) || 0) * 100) * (Number(item.quantity) || 0),
    0
  );

  const handleSave = async (status: "DRAFT" | "COMPLETED") => {
    const validItems = items.filter((item) => item.productId && item.quantity > 0);
    if (status === "COMPLETED" && validItems.length === 0) {
      toast.error("Please add at least one product before saving the purchase.");
      return;
    }

    const selectedVendor = vendors.find((v: any) => String(v.id) === String(vendorId));
    setIsSaving(true);
    try {
      await fetchClient("/purchases", {
        method: "POST",
        data: {
          vendorId: vendorId || undefined,
          supplierId: vendorId || undefined,
          vendorName: selectedVendor ? selectedVendor.name || selectedVendor.companyName : undefined,
          billNumber: billNumber.trim() || undefined,
          challanNumber: challanNumber.trim() || undefined,
          purchaseDate: purchaseDate ? new Date(`${purchaseDate}T00:00:00`).toISOString() : undefined,
          notes: notes.trim() || undefined,
          status,
          items: validItems.map((item) => {
            const product = products.find((p: any) => String(p.id) === String(item.productId));
            const unitCost = Math.round((Number(item.unitCostRupees) || 0) * 100);
            return {
              productId: item.productId,
              productName: product?.name || "",
              quantity: Number(item.quantity),
              unitCost,
              totalCost: unitCost * Number(item.quantity),
            };
          }),
          totalAmount: totalPaise,
          netAmount: totalPaise,
        },
      });
      toast.success(status === "DRAFT" ? "Purchase draft saved" : "Purchase recorded and stock updated");
      router.push("/purchases");
    } catch (error: any) {
      toast.error(error?.message || "Failed to save purchase");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PageContainer
      title="New Purchase"
      description="Create a new draft or log an incoming challan."
      action={
        <>
          <Button variant="outline" onClick={() => handleSave("DRAFT")} disabled={isSaving}>
            Save as Draft
          </Button>
          <Button onClick={() => handleSave("COMPLETED")} disabled={isSaving}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Save Purchase
          </Button>
        </>
      }
    >
      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Bill Information</CardTitle>
            <CardDescription>Enter supplier details and document tracking numbers.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="supplier">Supplier</Label>
                <Link href="/vendors/new" className="text-xs text-primary hover:underline">
                  + Add supplier
                </Link>
              </div>
              <Select value={vendorId} onValueChange={(v) => setVendorId(v || "")}>
                <SelectTrigger id="supplier" className="w-full">
                  <SelectValue
                    placeholder={
                      vendorsLoading
                        ? "Loading suppliers…"
                        : vendors.length === 0
                          ? "No suppliers added yet"
                          : "Select Supplier"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {vendors.length === 0 && !vendorsLoading && (
                    <div className="px-3 py-2 text-sm text-muted-foreground">
                      No suppliers found.{" "}
                      <Link href="/vendors/new" className="text-primary underline">
                        Add your first supplier
                      </Link>
                    </div>
                  )}
                  {vendors.map((v: any) => (
                    <SelectItem key={v.id} value={String(v.id)}>
                      {v.name || v.companyName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!vendorsLoading && vendors.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Suppliers are managed under <Link href="/vendors" className="underline">Vendors</Link>. Add one to record a purchase.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="billNumber">Tax Invoice No.</Label>
              <Input
                id="billNumber"
                placeholder="Leave empty if challan"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="challanNumber">Challan No.</Label>
              <Input
                id="challanNumber"
                placeholder="Enter delivery challan"
                value={challanNumber}
                onChange={(e) => setChallanNumber(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="date">Purchase Date</Label>
              <Input
                id="date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
            <div className="space-y-2 md:col-span-2 lg:col-span-4">
              <Label htmlFor="notes">Notes (Optional)</Label>
              <Input
                id="notes"
                placeholder="Any remarks about this purchase bill..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Purchase Items</CardTitle>
              <CardDescription>Add products and unit cost prices received in this bill.</CardDescription>
            </div>
            <Button variant="secondary" size="sm" onClick={handleAddItem} className="w-full sm:w-auto">
              <Plus className="mr-2 h-4 w-4" />
              Add Standard Product
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 border-2 border-dashed rounded-lg bg-muted/40">
                <p className="text-muted-foreground mb-4">
                  No items added yet. Add standard products now, or save a draft and use Lens Grid on the Purchases page.
                </p>
                <Button variant="secondary" onClick={handleAddItem}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add Standard Product
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {items.map((item) => {
                    const lineTotal = (Number(item.unitCostRupees) || 0) * (Number(item.quantity) || 0);
                    return (
                      <div key={item.rowId} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end p-3 rounded-lg border border-border bg-muted/20">
                        <div className="md:col-span-5 space-y-1">
                          <Label className="text-xs">Product</Label>
                          <Select value={item.productId} onValueChange={(v) => handleProductChange(item.rowId, v || "")}>
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Select product..." />
                            </SelectTrigger>
                            <SelectContent>
                              {products.map((p: any) => (
                                <SelectItem key={p.id} value={String(p.id)}>
                                  {p.name} ({p.sku})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="md:col-span-2 space-y-1">
                          <Label className="text-xs">Quantity</Label>
                          <Input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((r) =>
                                  r.rowId === item.rowId ? { ...r, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) } : r
                                )
                              )
                            }
                          />
                        </div>
                        <div className="md:col-span-2 space-y-1">
                          <Label className="text-xs">Unit Cost (₹)</Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.unitCostRupees}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((r) =>
                                  r.rowId === item.rowId ? { ...r, unitCostRupees: Math.max(0, parseFloat(e.target.value) || 0) } : r
                                )
                              )
                            }
                          />
                        </div>
                        <div className="md:col-span-2 text-right font-mono text-sm font-semibold py-2">
                          ₹{lineTotal.toFixed(2)}
                        </div>
                        <div className="md:col-span-1 flex justify-end">
                          <Button variant="ghost" size="icon" className="text-destructive" onClick={() => handleRemoveItem(item.rowId)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-end pt-3 border-t border-border">
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Estimated Bill Total</div>
                    <div className="text-xl font-bold font-mono">₹{(totalPaise / 100).toFixed(2)}</div>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
