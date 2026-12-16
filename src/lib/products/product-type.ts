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

/** Whether checkout should check and deduct stock for this product. */
export function tracksInventory(product: { trackInventory?: boolean | null; isLabOrderItem?: boolean | null } | null | undefined): boolean {
  if (!product) return true;
  return product.trackInventory !== false && product.isLabOrderItem !== true;
}
