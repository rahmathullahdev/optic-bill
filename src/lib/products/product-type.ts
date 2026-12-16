/**
 * Maps a category name to the product type stored on product documents.
 * Shared by the full product form and the quick "Add item" dialog so both
 * save the same `productType` for the same category.
 */
export function productTypeForCategory(categoryName: string | null | undefined): string {
  const lower = String(categoryName || "").toLowerCase();
  if (lower.includes("frame")) return "FRAME";
  if (lower.includes("sunglass")) return "SUNGLASSES";
  if (lower.includes("contact")) return "CONTACT_LENS";
  if (lower.includes("lens")) return "LENS";
  if (lower.includes("solution")) return "SOLUTION";
  if (lower.includes("non-chargeable") || lower.includes("non chargeable")) return "NON_CHARGEABLE";
  return "OTHER";
}

/** GST slabs offered on product forms. */
export const TAX_RULES = [
  { value: 18, label: "18% GST (Frames & Sunglasses)" },
  { value: 12, label: "12% GST (Lenses & Contact Lenses)" },
  { value: 5, label: "5% GST (Medical / Clinical)" },
  { value: 0, label: "0% GST (Exempt / Non-Taxable)" },
];

/** Default GST slab for a category, used when a product is created quickly. */
export function defaultGstForCategory(categoryName: string | null | undefined): number {
  const type = productTypeForCategory(categoryName);
  if (type === "FRAME" || type === "SUNGLASSES") return 18;
  if (type === "LENS" || type === "CONTACT_LENS") return 12;
  if (type === "NON_CHARGEABLE") return 0;
  return 18;
}

/** Lens-like products: ordered against a prescription and fulfilled through a lab job. */
export const LAB_PRODUCT_TYPES = ["LENS", "CONTACT_LENS"];

/** Product types stored on product documents, with labels for filters (same set as the reference ERP's product menu). */
export const PRODUCT_TYPES: { value: string; label: string }[] = [
  { value: "FRAME", label: "Frame" },
  { value: "LENS", label: "Lens" },
  { value: "SUNGLASSES", label: "Sunglasses" },
  { value: "CONTACT_LENS", label: "Contact Lens" },
  { value: "SOLUTION", label: "Solution" },
  { value: "NON_CHARGEABLE", label: "Non Chargeable" },
  { value: "OTHER", label: "Other" },
];

/**
 * Whether selling this product creates a lab job (and may carry an eye power).
 * Shared by the checkout route and the POS line list so both agree on which
 * lines get a prescription picker.
 */
export function needsLabJob(
  product: { isLabOrderItem?: boolean | null; trackInventory?: boolean | null; productType?: string | null } | null | undefined
): boolean {
  if (!product) return false;
  return (
    product.isLabOrderItem === true ||
    product.trackInventory === false ||
    LAB_PRODUCT_TYPES.includes(String(product.productType || "").toUpperCase())
  );
}

/**
 * Products flagged "Allow negative inventory" can be billed past zero stock
 * (the stock count goes negative and is corrected when the purchase is entered).
 */
export function allowsNegativeStock(product: { allowNegativeInventory?: boolean | null } | null | undefined): boolean {
  return product?.allowNegativeInventory === true;
}

/** Where a product record was first created; shown as "Created From" on the product list. */
export const CREATED_FROM_LABELS: Record<string, string> = {
  PRODUCT_FORM: "Product form",
  QUICK_ADD: "Billing (quick add)",
  PURCHASE: "Purchase entry",
  IMPORT: "Import",
  API: "API",
};
export function createdFromLabel(value: string | null | undefined): string {
  if (!value) return "Product form";
  return CREATED_FROM_LABELS[String(value).toUpperCase()] || String(value);
}

/** Whether checkout should check and deduct stock for this product. */
export function tracksInventory(product: { trackInventory?: boolean | null; isLabOrderItem?: boolean | null } | null | undefined): boolean {
  if (!product) return true;
  return product.trackInventory !== false && product.isLabOrderItem !== true;
}
