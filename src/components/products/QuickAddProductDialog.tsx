"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, PackagePlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategorySelector } from "@/components/products/CategorySelector";
import { ApiCategory, CategoryService } from "@/services/category.service";
import { ApiProduct, ProductService } from "@/services/product.service";
import { ApiAttributeDefinition, ProductAttributeService } from "@/services/product-attribute.service";
import { MasterService } from "@/services/master.service";
import { sameCategoryId } from "@/lib/category-id";
import { productTypeForCategory } from "@/lib/products/product-type";
import { useGstRates } from "@/hooks/useGstRates";

export type QuickAddContext = "sale" | "purchase";

interface QuickAddProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the created product. `another` is true when the user chose "Save & add another". */
  onCreated: (product: ApiProduct, another: boolean) => void;
  /** "sale": item is being billed now, so stock defaults to 1. "purchase": stock comes from the purchase, defaults to 0. */
  context?: QuickAddContext;
  defaultCategoryId?: string;
  /**
   * False when the bill being entered carries no tax (a "No tax" purchase, Bug 23): the HSN
   * and GST boxes are not asked for, and the item keeps the category's usual rate for sales.
   */
  askTax?: boolean;
}

interface QuickValues {
  categoryId: string;
  name: string;
  /** null: the shop's code for the category. */
  hsnCode: string | null;
  /** null: the shop's rate for the category. */
  gstPercent: number | null;
  costPrice: string;
  sellingPrice: string;
  mrp: string;
  initialStock: string;
  trackInventory: boolean;
  attributes: Record<string, string>;
}

function emptyValues(categoryId: string, context: QuickAddContext): QuickValues {
  return {
    categoryId,
    name: "",
    hsnCode: null,
    gstPercent: null,
    costPrice: "",
    sellingPrice: "",
    mrp: "",
    initialStock: context === "sale" ? "1" : "0",
    trackInventory: true,
    attributes: {},
  };
}

function toPaise(rupees: string): number {
  const n = parseFloat(rupees);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/**
 * Quick "Add item" used from New Invoice and Purchase: pick a category, type
 * the name and attributes (type-ahead from the category masters, free text
 * allowed), prices and GST, and the product is created and handed back so it
 * can be added to the bill immediately. "Save & add another" keeps the
 * category so several variants (colour, size, power) can be entered in a row.
 */
export function QuickAddProductDialog({
  open,
  onOpenChange,
  onCreated,
  context = "sale",
  defaultCategoryId,
  askTax = true,
}: QuickAddProductDialogProps) {
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [attributes, setAttributes] = useState<ApiAttributeDefinition[]>([]);
  const [brandMaster, setBrandMaster] = useState<string[]>([]);
  const [values, setValues] = useState<QuickValues>(() => emptyValues(defaultCategoryId || "", context));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createdFrom = context === "purchase" ? "PURCHASE" : "QUICK_ADD";

  useEffect(() => {
    if (!open) return;
    let active = true;
    CategoryService.getCategories()
      .then((cats) => {
        if (!active) return;
        setCategories(cats);
        setValues((v) => {
          if (v.categoryId) return v;
          const first = [...cats].filter((c) => c.isActive !== false).find((c) => c.name.toLowerCase().includes("frame")) || cats[0];
          return first ? { ...v, categoryId: first.id } : v;
        });
      })
      .catch(() => toast.error("Could not load categories"));
    return () => {
      active = false;
    };
  }, [open]);

  // Brand names from Settings > Masters feed the brand type-ahead in every category.
  useEffect(() => {
    if (!open) return;
    let active = true;
    MasterService.list("brand")
      .then((items) => { if (active) setBrandMaster(items.map((i) => i.name)); })
      .catch(() => { if (active) setBrandMaster([]); });
    return () => { active = false; };
  }, [open]);

  const hasBrandAttribute = attributes.some((a) => a.name.toLowerCase() === "brand");

  const selectedCategory = useMemo(
    () => categories.find((c) => sameCategoryId(c.id, values.categoryId)),
    [categories, values.categoryId]
  );
  const { ratesWith, rateFor, hsnFor } = useGstRates(open);
  const gstPercent = values.gstPercent ?? rateFor(selectedCategory?.name);
  const hsnCode = values.hsnCode ?? (selectedCategory ? hsnFor(selectedCategory.name) : "");

  useEffect(() => {
    if (!open || !values.categoryId) return;
    let active = true;
    ProductAttributeService.getAttributesByCategory(values.categoryId)
      .then((defs) => {
        if (active) setAttributes([...defs].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)));
      })
      .catch(() => {
        if (active) setAttributes([]);
      });
    return () => {
      active = false;
    };
  }, [open, values.categoryId]);

  const set = <K extends keyof QuickValues>(key: K, value: QuickValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const setAttribute = (name: string, value: string) =>
    setValues((v) => ({ ...v, attributes: { ...v.attributes, [name]: value } }));

  const handleCategoryChange = (categoryId: string) => {
    setValues((v) => ({ ...v, categoryId, attributes: {}, gstPercent: null, hsnCode: null }));
  };

  const reset = (keepCategory: boolean) => {
    setValues((v) => {
      const next = emptyValues(keepCategory ? v.categoryId : defaultCategoryId || "", context);
      if (keepCategory) { next.gstPercent = v.gstPercent; next.hsnCode = v.hsnCode; }
      return next;
    });
    setError(null);
  };

  const handleSave = async (another: boolean) => {
    const name = values.name.trim();
    if (!values.categoryId) return setError("Select a category.");
    if (!name) return setError("Item name is required.");
    const sellingPrice = toPaise(values.sellingPrice);
    if (context === "sale" && sellingPrice <= 0) return setError("Retail price is required to bill this item.");

    const attrs: Record<string, string> = {};
    for (const [k, v] of Object.entries(values.attributes)) {
      if (String(v || "").trim()) attrs[k] = String(v).trim();
    }

    setIsSaving(true);
    setError(null);
    try {
      const product = await ProductService.createProduct({
        name,
        categoryId: values.categoryId,
        productType: productTypeForCategory(selectedCategory?.name),
        hsnCode: hsnCode.trim() || undefined,
        gstPercent,
        costPrice: toPaise(values.costPrice),
        sellingPrice,
        mrp: values.mrp.trim() ? toPaise(values.mrp) : sellingPrice,
        initialStock: values.trackInventory ? Math.max(0, parseInt(values.initialStock, 10) || 0) : 0,
        trackInventory: values.trackInventory,
        createdFrom: createdFrom,
        attributes: attrs,
        brand: attrs.brand,
        isActive: true,
      } as any);
      const normalized: ApiProduct = {
        ...product,
        id: String((product as any).id ?? (product as any)._id ?? ""),
        categoryId: String((product as any).categoryId ?? ""),
        stock: Number((product as any).stock ?? (product as any).stockQuantity ?? 0),
        stockQuantity: Number((product as any).stockQuantity ?? (product as any).stock ?? 0),
        sellingPrice: Number((product as any).sellingPrice ?? 0),
        costPrice: Number((product as any).costPrice ?? 0),
      };
      toast.success(`${normalized.name} added`);
      onCreated(normalized, another);
      if (another) {
        reset(true);
      } else {
        reset(false);
        onOpenChange(false);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to save item");
    } finally {
      setIsSaving(false);
    }
  };

  const idPrefix = `quick-add-${context}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset(false);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-primary" />
            Add new item
          </DialogTitle>
          <DialogDescription>
            Enter the item once and it is saved to Products, so next time it can be picked from search. Attribute fields suggest
            values from the masters but accept anything you type.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label>Category</Label>
            <CategorySelector categories={categories} value={values.categoryId} onValueChange={handleCategoryChange} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${idPrefix}-name`}>
                Item name <span className="text-destructive">*</span>
              </Label>
              <Input
                id={`${idPrefix}-name`}
                autoFocus
                placeholder={selectedCategory ? `e.g. ${selectedCategory.name} model / description` : "Item name"}
                value={values.name}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>

            {!hasBrandAttribute && (
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-attr-brand`}>Brand</Label>
                <Input
                  id={`${idPrefix}-attr-brand`}
                  list={brandMaster.length > 0 ? `${idPrefix}-attr-brand-list` : undefined}
                  placeholder={brandMaster.length > 0 ? "Type or pick brand" : "Brand (optional)"}
                  value={values.attributes.brand ?? ""}
                  onChange={(e) => setAttribute("brand", e.target.value)}
                  autoComplete="off"
                />
                {brandMaster.length > 0 && (
                  <datalist id={`${idPrefix}-attr-brand-list`}>
                    {brandMaster.map((b) => <option key={b} value={b} />)}
                  </datalist>
                )}
              </div>
            )}

            {attributes.map((attr) => {
              const listId = `${idPrefix}-attr-${attr.name}-list`;
              const own = (attr.options || []).filter((o) => o.isActive !== false).map((o) => ({ id: String(o.id), value: o.value }));
              const options =
                attr.name.toLowerCase() === "brand"
                  ? [...own, ...brandMaster.filter((b) => !own.some((o) => o.value.toLowerCase() === b.toLowerCase())).map((b) => ({ id: `master-${b}`, value: b }))]
                  : own;
              const isNumber = attr.inputType === "NUMBER";
              return (
                <div key={String(attr.id)} className="space-y-1.5">
                  <Label htmlFor={`${idPrefix}-attr-${attr.name}`}>{attr.label}</Label>
                  <Input
                    id={`${idPrefix}-attr-${attr.name}`}
                    type={isNumber ? "number" : "text"}
                    list={options.length > 0 ? listId : undefined}
                    placeholder={options.length > 0 ? `Type or pick ${attr.label.toLowerCase()}` : `Enter ${attr.label.toLowerCase()}`}
                    value={values.attributes[attr.name] ?? ""}
                    onChange={(e) => setAttribute(attr.name, e.target.value)}
                    autoComplete="off"
                  />
                  {options.length > 0 && (
                    <datalist id={listId}>
                      {options.map((o) => (
                        <option key={String(o.id)} value={o.value} />
                      ))}
                    </datalist>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 rounded-lg border border-border bg-muted/20 p-3">
            {askTax ? (<>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-hsn`}>HSN code</Label>
              <Input id={`${idPrefix}-hsn`} placeholder="e.g. 9004" value={hsnCode} onChange={(e) => set("hsnCode", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>GST %</Label>
              <Select value={String(gstPercent)} onValueChange={(v) => v !== null && set("gstPercent", Number(v))}>
                <SelectTrigger id={`${idPrefix}-gst`} className="w-full">
                  <SelectValue placeholder="GST" />
                </SelectTrigger>
                <SelectContent>
                  {ratesWith(gstPercent).map((r) => (
                    <SelectItem key={r.value} value={String(r.value)}>
                      {r.value}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            </>) : (
              <p className="col-span-2 sm:col-span-4 text-xs text-muted-foreground self-center" data-testid={`${idPrefix}-no-tax`}>
                No tax on this bill, so GST is not asked here. The item is saved with the category&apos;s usual GST rate
                {gstPercent ? ` (${gstPercent}%)` : ""} for when it is sold.
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-cost`}>Purchase price (₹)</Label>
              <Input
                id={`${idPrefix}-cost`}
                type="number"
                min={0}
                step="0.01"
                placeholder="0.00"
                value={values.costPrice}
                onChange={(e) => set("costPrice", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-price`}>
                Retail price (₹) {context === "sale" && <span className="text-destructive">*</span>}
              </Label>
              <Input
                id={`${idPrefix}-price`}
                type="number"
                min={0}
                step="0.01"
                placeholder="0.00"
                value={values.sellingPrice}
                onChange={(e) => set("sellingPrice", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-mrp`}>MRP (₹)</Label>
              <Input
                id={`${idPrefix}-mrp`}
                type="number"
                min={0}
                step="0.01"
                placeholder="Same as retail"
                value={values.mrp}
                onChange={(e) => set("mrp", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-stock`}>{context === "sale" ? "Quantity in hand" : "Opening stock"}</Label>
              <Input
                id={`${idPrefix}-stock`}
                type="number"
                min={0}
                step="1"
                value={values.initialStock}
                disabled={!values.trackInventory}
                onChange={(e) => set("initialStock", e.target.value)}
              />
            </div>
            <div className="space-y-1.5 col-span-2">
              <Label>Track inventory</Label>
              <div className="flex items-center gap-3 h-9">
                <Switch id={`${idPrefix}-track`} checked={values.trackInventory} onCheckedChange={(v) => set("trackInventory", !!v)} />
                <span className="text-xs text-muted-foreground">
                  {values.trackInventory ? "Stock is counted and checked at billing." : "Service / made-to-order item, billed without stock."}
                </span>
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button type="button" variant="outline" onClick={() => handleSave(true)} disabled={isSaving} id={`${idPrefix}-save-another`}>
            Save &amp; add another
          </Button>
          <Button type="button" onClick={() => handleSave(false)} disabled={isSaving} id={`${idPrefix}-save`}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {context === "sale" ? "Save & add to bill" : "Save & add to purchase"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
