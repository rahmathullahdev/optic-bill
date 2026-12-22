"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Save, Trash2, Loader2, Lock, Package, PackagePlus } from "lucide-react";
import { fetchClient } from "@/lib/api-client";
import { useFetch } from "@/hooks/useApi";
import { dayKey } from "@/lib/dates";
import { formatCurrency } from "@/lib/utils";
import { toast } from "sonner";
import { SupplierPicker } from "@/components/purchases/SupplierPicker";
import { PurchaseLineOptions, lineExtras, type PurchaseLineExtras } from "@/components/purchases/PurchaseLineOptions";
import { PurchaseGstDialog, type GstDifference } from "@/components/purchases/PurchaseGstDialog";
import { useBranches } from "@/hooks/useBranches";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { QuickAddProductDialog } from "@/components/products/QuickAddProductDialog";
import { ApiVendor, VendorService } from "@/services/vendor.service";
import { ApiProduct, ProductService } from "@/services/product.service";
import { PURCHASE_TAX_RULES, PurchaseTaxRule, itemTotals, purchaseTotals } from "@/lib/purchases/totals";

interface PurchaseRow extends PurchaseLineExtras {
  rowId: string;
  product: ApiProduct;
  quantity: number;
  unitCostRupees: string;
  discountPercent: string;
  gstPercent: number;
  /** GST % on the completed bill being edited. */
  billedGst?: number;
  retailPriceRupees: string;
  trackInventory: boolean;
}

const toPaise = (rupees: string | number) => {
  const n = typeof rupees === "number" ? rupees : parseFloat(rupees);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const toRupees = (paise: number | undefined | null) => (Number(paise) || 0) / 100;
const newRowId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * New purchase bill, in the order the shop works: supplier and bill details
 * first, then items. Items can be searched from Products or created on the
 * spot; each row carries purchase price, discount, GST and the retail price
 * that will be written back to the product when the bill is saved.
 */
function NewPurchaseForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const draftId = searchParams.get("draft");
  const editId = searchParams.get("edit");
  const loadId = draftId || editId;
  const isEdit = !!editId;

  const [vendor, setVendor] = useState<ApiVendor | null>(null);
  const [billNumber, setBillNumber] = useState("");
  const [challanNumber, setChallanNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() => dayKey(new Date()));
  const [taxRule, setTaxRule] = useState<PurchaseTaxRule>("GST");
  // Where the goods arrive; the branch picked in the header bar until changed here.
  const { branches, several, current } = useBranches();
  const [branchId, setBranchId] = useState("");
  const receiving = branches.find((b) => String(b.id) === branchId) || current;
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<PurchaseRow[]>([]);
  const [additionalDiscount, setAdditionalDiscount] = useState("");
  const [otherCost, setOtherCost] = useState("");
  const [taxLedgerId, setTaxLedgerId] = useState("");
  const taxLedgers = useFetch<{ data: { id: string; name: string }[] }>("/accounts/tax-ledgers").data?.data || [];
  const [isSaving, setIsSaving] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [createdProducts, setCreatedProducts] = useState<ApiProduct[]>([]);
  const [loadingDraft, setLoadingDraft] = useState(!!loadId);
  const [loadedStatus, setLoadedStatus] = useState<string>("");
  const [editReason, setEditReason] = useState("");
  const [gstQuestion, setGstQuestion] = useState<GstDifference[]>([]);

  // Resume a saved draft, or load a completed bill for editing
  useEffect(() => {
    if (!loadId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetchClient<{ success: boolean; data: any }>(`/purchases/${encodeURIComponent(loadId)}`);
        const d = res.data;
        if (!active || !d) return;
        const st = String(d.status || "COMPLETED").toUpperCase();
        if (draftId && st !== "DRAFT") {
          toast.error("That purchase is already completed.");
          router.replace(`/purchases/new?edit=${encodeURIComponent(draftId)}`);
          return;
        }
        if (editId && st === "CANCELLED") {
          toast.error("A cancelled purchase cannot be edited.");
          router.replace("/purchases");
          return;
        }
        setLoadedStatus(st);
        if (d.vendorId || d.supplierId) {
          VendorService.getVendorById(String(d.vendorId || d.supplierId)).then((v) => active && setVendor(v)).catch(() => null);
        }
        setBillNumber(d.billNumber || "");
        setChallanNumber(d.challanNumber || "");
        if (d.purchaseDate) setPurchaseDate(String(d.purchaseDate).slice(0, 10));
        if (d.taxRule) setTaxRule(d.taxRule);
        if (d.branchId) setBranchId(String(d.branchId));
        setNotes(d.notes || "");
        setAdditionalDiscount(d.additionalDiscount ? String(toRupees(d.additionalDiscount)) : "");
        setOtherCost(d.otherCost ? String(toRupees(d.otherCost)) : "");
        setTaxLedgerId(d.taxLedgerId || "");
        const items: any[] = Array.isArray(d.items) ? d.items : [];
        const loaded: PurchaseRow[] = [];
        for (const it of items) {
          let product: ApiProduct | null = null;
          try {
            product = await ProductService.getProductById(it.productId);
          } catch {
            product = { id: String(it.productId), name: it.productName || "Unknown item", sku: "", isActive: true } as any;
          }
          loaded.push({
            rowId: newRowId(),
            product: product!,
            quantity: Number(it.quantity) || 1,
            unitCostRupees: String(toRupees(it.unitCost)),
            discountPercent: it.discountPercent ? String(it.discountPercent) : "",
            gstPercent: Number(it.gstPercent ?? product?.gstPercent ?? 0),
            billedGst: st === "DRAFT" ? undefined : Number(it.gstPercent) || 0,
            retailPriceRupees: it.retailPrice ? String(toRupees(it.retailPrice)) : product ? String(toRupees(product.sellingPrice)) : "",
            trackInventory: it.trackInventory !== false,
            ...lineExtras(product!, it),
          });
        }
        if (active) setRows(loaded);
      } catch (err: any) {
        toast.error(err?.message || "Could not load draft");
      } finally {
        if (active) setLoadingDraft(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadId, draftId, editId, router]);

  const headerComplete = !!vendor && (billNumber.trim() !== "" || challanNumber.trim() !== "") && purchaseDate !== "";

  const addProduct = (product: ApiProduct) => {
    setRows((prev) => {
      const existing = prev.find((r) => r.product.id === product.id);
      if (existing) {
        return prev.map((r) => (r.product.id === product.id && !r.powers ? { ...r, quantity: r.quantity + 1 } : r));
      }
      return [
        ...prev,
        {
          rowId: newRowId(),
          product,
          quantity: 1,
          unitCostRupees: product.costPrice ? String(toRupees(product.costPrice)) : "",
          discountPercent: "",
          gstPercent: Number(product.gstPercent ?? 0),
          retailPriceRupees: product.sellingPrice ? String(toRupees(product.sellingPrice)) : "",
          trackInventory: (product as any).trackInventory !== false,
          ...lineExtras(product),
        },
      ];
    });
  };

  const updateRow = (rowId: string, patch: Partial<PurchaseRow>) =>
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  const removeRow = (rowId: string) => setRows((prev) => prev.filter((r) => r.rowId !== rowId));

  const itemInputs = useMemo(
    () =>
      rows.map((r) => ({
        productId: r.product.id,
        productName: r.product.name,
        quantity: Number(r.quantity) || 0,
        unitCost: toPaise(r.unitCostRupees),
        discountPercent: parseFloat(r.discountPercent) || 0,
        gstPercent: Number(r.gstPercent) || 0,
        retailPrice: r.retailPriceRupees.trim() ? toPaise(r.retailPriceRupees) : undefined,
        trackInventory: r.trackInventory,
        hsnCode: r.hsnCode.trim() || undefined,
        barcodeOption: r.barcodeOption,
        unitFactor: r.unitFactor,
        powers: r.powers,
      })),
    [rows]
  );

  const totals = useMemo(
    () => purchaseTotals(itemInputs, { taxRule, additionalDiscount: toPaise(additionalDiscount), otherCost: toPaise(otherCost) }),
    [itemInputs, taxRule, additionalDiscount, otherCost]
  );

  /** Lines whose GST is not the product's. An edited bill only asks about rates changed in this edit. */
  const gstDifferences = (): GstDifference[] =>
    taxRule === "NONE" ? [] : rows
      .filter((r) => r.gstPercent !== (Number(r.product.gstPercent) || 0) && r.gstPercent !== r.billedGst)
      .map((r) => ({ productId: r.product.id, name: r.product.name, billGst: r.gstPercent, productGst: Number(r.product.gstPercent) || 0 }));

  /** `updateGstOf` is the answer to the GST question; left out until it has been asked. */
  const handleSave = async (status: "DRAFT" | "COMPLETED", updateGstOf?: string[]) => {
    if (status === "COMPLETED" || isEdit) {
      if (!vendor) return toast.error("Select a supplier first.");
      if (!billNumber.trim() && !challanNumber.trim()) return toast.error("Enter the supplier's bill number or challan number.");
      if (itemInputs.length === 0) return toast.error("Add at least one item.");
      const missingPrice = rows.find((r) => toPaise(r.unitCostRupees) <= 0);
      if (missingPrice) return toast.error(`Enter the purchase price for ${missingPrice.product.name}.`);
      const different = gstDifferences();
      if (!updateGstOf && different.length) return setGstQuestion(different);
    }

    const payload = {
      vendorId: vendor?.id,
      supplierId: vendor?.id,
      vendorName: vendor?.name,
      billNumber: billNumber.trim() || undefined,
      challanNumber: challanNumber.trim() || undefined,
      purchaseDate: purchaseDate ? new Date(`${purchaseDate}T00:00:00`).toISOString() : undefined,
      taxRule,
      branchId: several && receiving ? String(receiving.id) : undefined,
      notes: notes.trim() || undefined,
      status: isEdit ? undefined : status,
      items: itemInputs,
      updateGstOf: updateGstOf?.length ? updateGstOf : undefined,
      additionalDiscount: toPaise(additionalDiscount),
      otherCost: toPaise(otherCost),
      taxLedgerId: taxLedgerId || null,
      editReason: isEdit ? editReason.trim() || undefined : undefined,
    };

    setIsSaving(true);
    try {
      if (loadId) {
        await fetchClient(`/purchases/${encodeURIComponent(loadId)}`, { method: "PUT", data: payload });
      } else {
        await fetchClient("/purchases", { method: "POST", data: payload });
      }
      toast.success(isEdit ? "Purchase bill updated; stock and supplier total adjusted" : status === "DRAFT" ? "Purchase draft saved" : "Purchase recorded and stock updated");
      router.push(isEdit ? "/purchases/edit-history" : "/purchases");
    } catch (error: any) {
      toast.error(error?.message || "Failed to save purchase");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PageContainer
      title={isEdit ? "Edit Purchase Bill" : draftId ? "Resume Purchase Draft" : "New Purchase"}
      description={isEdit ? `Change the bill details or items. Stock and the supplier's total move by the difference, and the previous version is kept in Edit History${loadedStatus ? ` (status ${loadedStatus})` : ""}.` : "Enter the supplier bill first, then add the items received."}
      action={
        <>
          {!isEdit && (
            <Button variant="outline" onClick={() => handleSave("DRAFT")} disabled={isSaving || loadingDraft} id="purchase-save-draft">
              Save as Draft
            </Button>
          )}
          <Button onClick={() => handleSave("COMPLETED")} disabled={isSaving || loadingDraft} id="purchase-save">
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            {isEdit ? "Save Changes" : "Save Purchase"}
          </Button>
        </>
      }
    >
      <div className="grid gap-6">
        {isEdit && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm flex flex-col sm:flex-row sm:items-center gap-2" id="purchase-edit-banner">
            <span className="flex-1 text-amber-900 dark:text-amber-200">You are editing a bill that has already been received into stock.</span>
            <Input id="purchase-edit-reason" className="sm:w-72 bg-background" placeholder="Reason for the edit (optional)" value={editReason} onChange={(e) => setEditReason(e.target.value)} />
          </div>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Bill Information</CardTitle>
            <CardDescription>Supplier, the supplier&apos;s bill or challan number, date and tax rule.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2 lg:col-span-2">
              <Label htmlFor="purchase-supplier">
                Supplier <span className="text-destructive">*</span>
              </Label>
              <SupplierPicker value={vendor?.id} vendor={vendor} onChange={setVendor} disabled={loadingDraft} />
              {vendor?.gstNumber && (
                <p className="text-xs text-muted-foreground">
                  GSTIN {vendor.gstNumber}
                  {vendor.state ? ` · ${vendor.state}` : ""}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="billNumber">
                Bill / Tax Invoice No. <span className="text-destructive">*</span>
              </Label>
              <Input id="billNumber" placeholder="Supplier's bill number" value={billNumber} onChange={(e) => setBillNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="challanNumber">Challan No.</Label>
              <Input id="challanNumber" placeholder="If goods came on challan" value={challanNumber} onChange={(e) => setChallanNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="date">
                Bill Date <span className="text-destructive">*</span>
              </Label>
              <Input id="date" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Tax Rule</Label>
              <Select value={taxRule} onValueChange={(v) => v && setTaxRule(v as PurchaseTaxRule)}>
                <SelectTrigger id="purchase-tax-rule" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PURCHASE_TAX_RULES.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label} — {r.hint}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {several && (
              <div className="space-y-2">
                <Label>Received at</Label>
                <Select value={receiving ? String(receiving.id) : ""} onValueChange={(v) => v && setBranchId(v)} disabled={isEdit && loadedStatus !== "DRAFT"}>
                  <SelectTrigger id="purchase-branch" className="w-full"><SelectValue>{receiving?.name}</SelectValue></SelectTrigger>
                  <SelectContent>{branches.map((b) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {taxLedgers.length > 0 && (
              <div className="space-y-2">
                <Label>Tax ledger</Label>
                <Select value={taxLedgerId || "default"} onValueChange={(v) => setTaxLedgerId(!v || v === "default" ? "" : v)}>
                  <SelectTrigger id="purchase-tax-ledger" className="w-full"><SelectValue>{taxLedgers.find((l) => l.id === taxLedgerId)?.name || "Input GST"}</SelectValue></SelectTrigger>
                  <SelectContent><SelectItem value="default">Input GST</SelectItem>{taxLedgers.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="notes">Notes (Optional)</Label>
              <Input id="notes" placeholder="Any remarks about this purchase bill..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Purchase Items</CardTitle>
              <CardDescription>
                {headerComplete ? "Search an existing product or add a new item to this bill." : "Complete the bill information above to add items."}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {!headerComplete ? (
              <div className="flex items-center gap-3 p-4 rounded-lg border border-dashed bg-muted/30 text-sm text-muted-foreground" id="purchase-items-locked">
                <Lock className="h-4 w-4 shrink-0" />
                Select the supplier and enter the bill or challan number and date first. Items stay locked until then.
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1">
                  <SearchPicker<ApiProduct>
                    id="purchase-product-search-btn"
                    placeholder="Search product by name, SKU, barcode or brand..."
                    icon={<Package className="h-4 w-4 shrink-0" />}
                    searchPlaceholder="Type to search products"
                    emptyText="No product found. Use “Add new item” below."
                    load={(search) => ProductService.getProducts({ search, limit: 40 })}
                    extraItems={createdProducts}
                    getKey={(p) => p.id}
                    onSelect={addProduct}
                    renderItem={(p) => (
                      <div className="flex flex-col flex-1 gap-0.5 py-1">
                        <div className="flex justify-between items-start gap-3">
                          <span className="font-medium text-foreground">{p.name}</span>
                          <span className="text-xs text-muted-foreground whitespace-nowrap">Cost {formatCurrency(p.costPrice || 0)}</span>
                        </div>
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>
                            SKU {p.sku}
                            {p.barcode ? ` · ${p.barcode}` : ""}
                          </span>
                          <span>Stock {Number(p.stock ?? p.stockQuantity ?? 0)}</span>
                        </div>
                      </div>
                    )}
                    footer={(close) => (
                      <Button
                        type="button"
                        variant="outline"
                        id="purchase-product-quick-add"
                        className="w-full justify-start text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                        onClick={() => {
                          close();
                          setQuickAddOpen(true);
                        }}
                      >
                        <PackagePlus className="mr-2 h-4 w-4" />
                        Add new item (not in product list)
                      </Button>
                    )}
                  />
                </div>
                <Button type="button" variant="secondary" onClick={() => setQuickAddOpen(true)} id="purchase-add-new-item">
                  <PackagePlus className="mr-2 h-4 w-4" />
                  Add new item
                </Button>
              </div>
            )}

            {rows.length > 0 && (
              <>
                <div className="hidden lg:grid grid-cols-12 gap-2 px-3 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <div className="col-span-3">Item</div>
                  <div className="col-span-1">Qty</div>
                  <div className="col-span-2">Purchase ₹</div>
                  <div className="col-span-1">Disc %</div>
                  <div className="col-span-1">GST %</div>
                  <div className="col-span-2">Retail ₹</div>
                  <div className="col-span-1 text-right">Total</div>
                  <div className="col-span-1" />
                </div>
                <div className="space-y-2">
                  {rows.map((row, idx) => {
                    const t = itemTotals(itemInputs[idx], taxRule);
                    return (
                      <div key={row.rowId} className="grid grid-cols-2 lg:grid-cols-12 gap-2 items-center p-3 rounded-lg border border-border bg-muted/20" data-testid="purchase-row">
                        <div className="col-span-2 lg:col-span-3 min-w-0">
                          <div className="font-medium text-sm truncate">{row.product.name}</div>
                          <div className="text-xs text-muted-foreground truncate">{row.product.sku || "New item"}</div>
                          <label className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                            <Checkbox checked={row.trackInventory} onCheckedChange={(v) => updateRow(row.rowId, { trackInventory: !!v })} />
                            Track inventory
                          </label>
                        </div>
                        <div className="lg:col-span-1">
                          <Label className="lg:hidden text-xs">Qty</Label>
                          <Input
                            type="number"
                            min={1}
                            aria-label="Quantity"
                            value={row.quantity}
                            disabled={!!row.powers}
                            title={row.powers ? "Set by the powers below" : undefined}
                            onChange={(e) => updateRow(row.rowId, { quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                          />
                        </div>
                        <div className="lg:col-span-2">
                          <Label className="lg:hidden text-xs">Purchase ₹</Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label="Purchase price"
                            placeholder="0.00"
                            value={row.unitCostRupees}
                            onChange={(e) => updateRow(row.rowId, { unitCostRupees: e.target.value })}
                          />
                        </div>
                        <div className="lg:col-span-1">
                          <Label className="lg:hidden text-xs">Disc %</Label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            aria-label="Discount percent"
                            placeholder="0"
                            value={row.discountPercent}
                            onChange={(e) => updateRow(row.rowId, { discountPercent: e.target.value })}
                          />
                        </div>
                        <div className="lg:col-span-1">
                          <Label className="lg:hidden text-xs">GST %</Label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="1"
                            aria-label="GST percent"
                            value={row.gstPercent}
                            disabled={taxRule === "NONE"}
                            onChange={(e) => updateRow(row.rowId, { gstPercent: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })}
                          />
                        </div>
                        <div className="lg:col-span-2">
                          <Label className="lg:hidden text-xs">Retail ₹</Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            aria-label="Retail price"
                            placeholder="Selling price"
                            value={row.retailPriceRupees}
                            onChange={(e) => updateRow(row.rowId, { retailPriceRupees: e.target.value })}
                          />
                        </div>
                        <div className="lg:col-span-1 text-right font-mono text-sm font-semibold">
                          {formatCurrency(t.total)}
                          {t.tax > 0 && <div className="text-[10px] font-normal text-muted-foreground">incl. tax {formatCurrency(t.tax)}</div>}
                        </div>
                        <div className="lg:col-span-1 flex justify-end">
                          <Button variant="ghost" size="icon" className="text-destructive" aria-label="Remove item" onClick={() => removeRow(row.rowId)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                        <PurchaseLineOptions product={row.product} quantity={row.quantity} extras={row} onChange={(patch) => updateRow(row.rowId, { ...patch, ...(patch.unitFactor ? { retailPriceRupees: String(toRupees(patch.unitFactor > 1 ? row.product.boxPrice : row.product.sellingPrice) || "") } : {}) })} />
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-border">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="purchase-additional-discount" className="text-xs">Additional discount (₹)</Label>
                      <Input id="purchase-additional-discount" type="number" min={0} step="0.01" placeholder="0.00" value={additionalDiscount} onChange={(e) => setAdditionalDiscount(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="purchase-other-cost" className="text-xs">Other cost: freight, packing (₹)</Label>
                      <Input id="purchase-other-cost" type="number" min={0} step="0.01" placeholder="0.00" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} />
                    </div>
                  </div>
                  <dl className="text-sm space-y-1 md:justify-self-end md:min-w-[280px]">
                    <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="font-mono">{formatCurrency(totals.subtotal)}</dd></div>
                    {totals.discountTotal > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Item discount</dt><dd className="font-mono">− {formatCurrency(totals.discountTotal)}</dd></div>}
                    {taxRule === "GST" && totals.taxTotal > 0 && (
                      <>
                        <div className="flex justify-between"><dt className="text-muted-foreground">CGST</dt><dd className="font-mono">{formatCurrency(totals.cgst)}</dd></div>
                        <div className="flex justify-between"><dt className="text-muted-foreground">SGST</dt><dd className="font-mono">{formatCurrency(totals.sgst)}</dd></div>
                      </>
                    )}
                    {taxRule === "IGST" && totals.taxTotal > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">IGST</dt><dd className="font-mono">{formatCurrency(totals.igst)}</dd></div>}
                    {totals.additionalDiscount > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Additional discount</dt><dd className="font-mono">− {formatCurrency(totals.additionalDiscount)}</dd></div>}
                    {totals.otherCost > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Other cost</dt><dd className="font-mono">{formatCurrency(totals.otherCost)}</dd></div>}
                    <div className="flex justify-between pt-2 border-t border-border text-base font-bold">
                      <dt>Bill total</dt>
                      <dd className="font-mono" id="purchase-net-total">{formatCurrency(totals.netAmount)}</dd>
                    </div>
                  </dl>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <PurchaseGstDialog
        lines={gstQuestion}
        onClose={() => setGstQuestion([])}
        onAnswer={(update) => {
          const ids = gstQuestion.map((l) => l.productId);
          setGstQuestion([]);
          void handleSave("COMPLETED", update ? ids : []);
        }}
      />

      <QuickAddProductDialog
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        context="purchase"
        askTax={taxRule !== "NONE"}
        onCreated={(product) => {
          setCreatedProducts((prev) => [product, ...prev]);
          addProduct(product);
        }}
      />
    </PageContainer>
  );
}

export default function NewPurchasePage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted-foreground py-8 text-center">Loading…</div>}>
      <NewPurchaseForm />
    </Suspense>
  );
}
