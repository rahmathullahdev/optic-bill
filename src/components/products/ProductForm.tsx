"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

import { CategoryService, ApiCategory } from "@/services/category.service";
import { useServed, type Served } from "@/lib/served";
import { ProductService, ApiProduct } from "@/services/product.service";

import { CustomField } from "@/types/custom-field";
import { buildDynamicSchema } from "@/lib/dynamic-schema";
import { sameCategoryId } from "@/lib/category-id";
import { DEFAULT_PRODUCT_GST, productTypeForCategory } from "@/lib/products/product-type";
import { useGstRates } from "@/hooks/useGstRates";

import { ProductFormFields } from "./ProductFormFields";
import { ProductCustomFields } from "./ProductCustomFields";
import { ProductImageUploader } from "./ProductImageUploader";
import { ProductFormActions } from "./ProductFormActions";
import { ProductUpdateActions } from "./ProductUpdateActions";
import { ProductEditHeader } from "./ProductEditHeader";
import { UnsavedChangesGuard } from "./UnsavedChangesGuard";
import { OpticsLoader } from "@/components/ui/optics-loader";

const productSchema = z.object({
  name: z.string().min(2, "Name is required"),
  sku: z.string().optional(),
  barcode: z.string().optional(),
  categoryId: z.string({ required_error: "Category is required", invalid_type_error: "Category is required" }).min(1, "Category is required"),
  description: z.string().optional(),
  costPrice: z.number().min(0, "Must be >= 0"),
  mrp: z.preprocess((v) => (Number.isNaN(v) ? undefined : v), z.number().min(0, "Must be >= 0").optional()),
  sellingPrice: z.number().min(0, "Must be >= 0"),
  gstPercent: z.number().min(0).max(100),
  minStockAlert: z.number().min(0),
  initialStock: z.number().min(0).default(0),
  isActive: z.boolean(),
  allowNegativeInventory: z.boolean().default(false),
  hsnCode: z.string().max(20).optional(),
  trayNo: z.string().max(40).optional(),
  piecesPerBox: z.preprocess((v) => (Number.isNaN(v) ? undefined : v), z.number().int().min(0).max(1000).optional()),
  boxPrice: z.preprocess((v) => (Number.isNaN(v) ? undefined : v), z.number().min(0).optional()),
  productType: z.string().optional().default("OTHER"),
  customFields: z.record(z.any()).optional(),
});

interface ProductFormInnerProps {
  initialData?: ApiProduct;
  categories: ApiCategory[];
}

function ProductFormInner({ initialData, categories }: ProductFormInnerProps) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Track if we should reset or redirect after save
  const nextActionRef = useRef<"redirect" | "reset">("redirect");

  const isEditMode = !!initialData;
  const dynamicSchema = buildDynamicSchema(productSchema, []); // Relaxed for dynamic fields
  type DynamicProductValues = z.infer<typeof dynamicSchema>;

  const form = useForm<DynamicProductValues>({
    resolver: zodResolver(dynamicSchema),
    defaultValues: {
      name: initialData?.name || "",
      sku: initialData?.sku || "",
      barcode: initialData?.barcode || "",
      categoryId: initialData?.categoryId || "",
      description: initialData?.description || "",
      costPrice: initialData?.costPrice ? initialData.costPrice / 100 : 0,
      mrp: initialData?.mrp ? initialData.mrp / 100 : undefined,
      sellingPrice: initialData?.sellingPrice ? initialData.sellingPrice / 100 : 0,
      gstPercent: initialData ? initialData.gstPercent ?? 0 : DEFAULT_PRODUCT_GST.FRAME,
      minStockAlert: initialData?.minStockAlert ?? 5,
      initialStock: 0,
      isActive: initialData?.isActive ?? true,
      allowNegativeInventory: initialData?.allowNegativeInventory === true,
      hsnCode: initialData?.hsnCode || "",
      trayNo: initialData?.trayNo || "",
      piecesPerBox: initialData?.piecesPerBox || undefined,
      boxPrice: initialData?.boxPrice ? initialData.boxPrice / 100 : undefined,
      productType: (initialData as any)?.productType || "OTHER",
      // Dynamic fields loaded directly from the JSONB blob
      customFields: initialData?.attributes || {},
    },
  });

  const { formState: { isDirty } } = form;
  
  const selectedCategoryId = form.watch("categoryId");

  // Auto-sync productType to category name
  useEffect(() => {
    if (selectedCategoryId && categories.length > 0) {
      const selectedCat = categories.find((c) => sameCategoryId(c.id, selectedCategoryId));
      if (selectedCat) {
        form.setValue("productType", productTypeForCategory(selectedCat.name), { shouldDirty: true });
      }
    }
  }, [selectedCategoryId, categories, form]);

  // A new product starts with the shop's GST rate and HSN code for its category. A saved one keeps its own.
  const filledHsn = useRef("");
  const { rateFor, hsnFor, ready: ratesReady } = useGstRates(!isEditMode);
  useEffect(() => {
    if (isEditMode || !ratesReady || !selectedCategoryId) return;
    const cat = categories.find((c) => sameCategoryId(c.id, selectedCategoryId));
    if (!cat) return;
    form.setValue("gstPercent", rateFor(cat.name));
    // A code typed by hand stays when the category changes.
    if ((form.getValues("hsnCode") || "") === filledHsn.current) {
      filledHsn.current = hsnFor(cat.name);
      form.setValue("hsnCode", filledHsn.current);
    }
  }, [isEditMode, ratesReady, rateFor, hsnFor, selectedCategoryId, categories, form]);

  const { data: attributesResponse, refetch: refetchAttributes } = useFetch<{ success: boolean, data: any[] }>(
    `/product-attributes/categories/${selectedCategoryId || '0'}/attributes`,
    { enabled: !!selectedCategoryId }
  );
  const categoryAttributes = attributesResponse?.data || [];

  const [inlineOptionModal, setInlineOptionModal] = useState<{ isOpen: boolean, fieldId: string | number | null, value: string }>({ isOpen: false, fieldId: null, value: "" });

  const handleAddInlineOption = async () => {
    if (!inlineOptionModal.value || !inlineOptionModal.fieldId) return;
    try {
      await fetchClient(`/product-attributes/attributes/${inlineOptionModal.fieldId}/options`, {
        method: "POST",
        data: { value: inlineOptionModal.value }
      });
      toast.success("Option added successfully");
      
      // Select it automatically in the form
      const fieldDef = categoryAttributes.find(a => a.id === inlineOptionModal.fieldId);
      if (fieldDef) {
        form.setValue(`customFields.${fieldDef.name}` as any, inlineOptionModal.value, { shouldDirty: true });
      }
      
      setInlineOptionModal({ isOpen: false, fieldId: null, value: "" });
      refetchAttributes();
    } catch (e) {
      toast.error("Failed to add option");
    }
  };

  const onSubmit = async (values: DynamicProductValues) => {
    setIsSaving(true);
    setError(null);
    try {
      const { 
        initialStock, 
        customFields: cf, 
        ...rest 
      } = values as any;
      
      const payload = {
        ...rest,
        costPrice: Math.round((rest.costPrice || 0) * 100),
        mrp: rest.mrp != null ? Math.round(rest.mrp * 100) : undefined,
        sellingPrice: Math.round((rest.sellingPrice || 0) * 100),
        piecesPerBox: rest.piecesPerBox > 1 ? rest.piecesPerBox : null,
        boxPrice: rest.piecesPerBox > 1 && rest.boxPrice ? Math.round(rest.boxPrice * 100) : null,
        hsnCode: (rest.hsnCode || "").trim() || null,
        trayNo: (rest.trayNo || "").trim() || null,
        attributes: cf || {},
        initialStock: initialStock || 0,
      };

      if (isEditMode && initialData) {
        await ProductService.updateProduct(initialData.id, payload);
        toast.success("Product updated successfully");
      } else {
        await ProductService.createProduct(payload);
        toast.success("Product created successfully");
      }
      
      if (nextActionRef.current === "reset") {
        form.reset();
        nextActionRef.current = "redirect";
      } else {
        router.push("/products");
        router.refresh(); 
      }
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "An error occurred while saving.";
      setError(errMsg);
      toast.error("An error occurred while saving");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAndAddAnother = useCallback(() => {
    nextActionRef.current = "reset";
    form.handleSubmit(onSubmit)();
  }, [form, onSubmit]);

  const handleFormSubmit = useCallback(
    (e?: React.BaseSyntheticEvent) => {
      return form.handleSubmit(onSubmit)(e);
    },
    [form, onSubmit]
  );

  // Auto-select Frame (or first category) on create mode so optical parameters appear right away
  useEffect(() => {
    if (!isEditMode && categories.length > 0 && !form.getValues("categoryId")) {
      const defaultCat = categories.find((c) => c.name.toLowerCase() === "frame") || categories[0];
      if (defaultCat) {
        form.setValue("categoryId", defaultCat.id, { shouldDirty: false });
      }
    }
  }, [categories, isEditMode, form]);

  const selectedCat = categories.find((c) => sameCategoryId(c.id, selectedCategoryId));

  return (
    <div className="max-w-5xl mx-auto pb-12">
      {isEditMode && initialData && (
        <ProductEditHeader title={initialData.name} isDirty={isDirty} />
      )}
      
      {error && (
        <div className="mb-6 p-4 rounded-md bg-destructive/10 text-destructive border border-destructive/20 font-medium">
          {error}
        </div>
      )}

      <FormProvider {...form}>
        <UnsavedChangesGuard isDirty={isDirty} />
        <form onSubmit={handleFormSubmit} className="space-y-6">
          <ProductFormFields categories={categories} isEditMode={isEditMode}>
            {categoryAttributes.length > 0 && (
              <ProductCustomFields 
                customFields={categoryAttributes} 
                categoryName={selectedCat?.name}
                onAddOption={(fieldId) => setInlineOptionModal({ isOpen: true, fieldId, value: "" })}
              />
            )}
          </ProductFormFields>

          {/* Product Media */}
          <ProductImageUploader maxImages={5} />

          {/* Form Actions */}
          {isEditMode ? (
            <ProductUpdateActions isSaving={isSaving} isDirty={isDirty} />
          ) : (
            <ProductFormActions 
              isEditMode={false} 
              isSaving={isSaving} 
              onSaveAndAddAnother={handleSaveAndAddAnother} 
            />
          )}
        </form>
      </FormProvider>

      <Dialog open={inlineOptionModal.isOpen} onOpenChange={(open) => setInlineOptionModal(prev => ({ ...prev, isOpen: open }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New Option</DialogTitle>
            <DialogDescription>Create a new dropdown option. It will be saved permanently for future use.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Option Value</Label>
              <Input 
                autoFocus
                placeholder="e.g. Neon Green" 
                value={inlineOptionModal.value}
                onChange={(e) => setInlineOptionModal(prev => ({...prev, value: e.target.value}))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddInlineOption();
                  }
                }}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInlineOptionModal({ isOpen: false, fieldId: null, value: "" })}>Cancel</Button>
            <Button onClick={handleAddInlineOption}>Save Option</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export interface ProductFormProps {
  initialData?: ApiProduct;
  /** Categories loaded with the page on the server (lib/served); the form asks again only when they cannot stand. */
  servedCategories?: Served<ApiCategory[]> | null;
}

export function ProductForm({ initialData, servedCategories }: ProductFormProps) {
  const { data: first, fresh } = useServed(servedCategories);
  const [categories, setCategories] = useState<ApiCategory[]>(() => first ?? []);
  const [isLoading, setIsLoading] = useState(!first);

  useEffect(() => {
    if (fresh) return;
    const fetchData = async () => {
      try {
        const catData = await CategoryService.getCategories();
        setCategories(catData);
      } catch (err) {
        console.error("Failed to load form data", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [fresh]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <OpticsLoader size="lg" />
      </div>
    );
  }

  return <ProductFormInner initialData={initialData} categories={categories} />;
}
