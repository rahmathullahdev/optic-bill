/**
 * Purchase bill arithmetic, shared by the New Purchase screen and the
 * purchases API so the server never trusts client totals.
 *
 * All money values are integer paise. Percentages are plain numbers (0–100).
 */

export type PurchaseTaxRule = "GST" | "IGST" | "NONE";

export const PURCHASE_TAX_RULES: { value: PurchaseTaxRule; label: string; hint: string }[] = [
  { value: "GST", label: "GST (CGST + SGST)", hint: "Supplier in the same state" },
  { value: "IGST", label: "IGST", hint: "Supplier in another state" },
  { value: "NONE", label: "No tax", hint: "Unregistered supplier / exempt goods" },
];

export interface PurchaseItemInput {
  productId: string;
  productName?: string;
  quantity: number;
  /** Purchase price per unit, paise */
  unitCost: number;
  discountPercent?: number;
  gstPercent?: number;
  /** Selling price to store on the product, paise (optional) */
  retailPrice?: number;
  trackInventory?: boolean;
  /** Free-text, e.g. lens power for lens rows */
  description?: string;
}

export interface PurchaseItemTotals {
  gross: number;
  discount: number;
  taxable: number;
  tax: number;
  total: number;
}

export interface PurchaseTotals {
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  taxTotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  additionalDiscount: number;
  otherCost: number;
  netAmount: number;
}

export function itemTotals(item: PurchaseItemInput, taxRule: PurchaseTaxRule = "GST"): PurchaseItemTotals {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const unitCost = Math.max(0, Math.round(Number(item.unitCost) || 0));
  const gross = unitCost * qty;
  const discPct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
  const discount = Math.round((gross * discPct) / 100);
  const taxable = gross - discount;
  const gstPct = taxRule === "NONE" ? 0 : Math.max(0, Number(item.gstPercent) || 0);
  const tax = Math.round((taxable * gstPct) / 100);
  return { gross, discount, taxable, tax, total: taxable + tax };
}

export function purchaseTotals(
  items: PurchaseItemInput[],
  opts: { taxRule?: PurchaseTaxRule; additionalDiscount?: number; otherCost?: number } = {}
): PurchaseTotals {
  const taxRule = opts.taxRule || "GST";
  let subtotal = 0;
  let discountTotal = 0;
  let taxableTotal = 0;
  let taxTotal = 0;
  for (const item of items) {
    const t = itemTotals(item, taxRule);
    subtotal += t.gross;
    discountTotal += t.discount;
    taxableTotal += t.taxable;
    taxTotal += t.tax;
  }
  const additionalDiscount = Math.max(0, Math.round(Number(opts.additionalDiscount) || 0));
  const otherCost = Math.max(0, Math.round(Number(opts.otherCost) || 0));
  const half = Math.round(taxTotal / 2);
  return {
    subtotal,
    discountTotal,
    taxableTotal,
    taxTotal,
    cgst: taxRule === "GST" ? half : 0,
    sgst: taxRule === "GST" ? taxTotal - half : 0,
    igst: taxRule === "IGST" ? taxTotal : 0,
    additionalDiscount,
    otherCost,
    netAmount: Math.max(0, taxableTotal + taxTotal - additionalDiscount + otherCost),
  };
}

/** Normalises a raw item from the request body into a PurchaseItemInput. */
export function normalizePurchaseItem(raw: any): PurchaseItemInput {
  return {
    productId: String(raw?.productId || ""),
    productName: raw?.productName ? String(raw.productName) : undefined,
    quantity: Math.max(0, Number(raw?.quantity) || 0),
    unitCost: Math.max(0, Math.round(Number(raw?.unitCost) || 0)),
    discountPercent: Math.min(100, Math.max(0, Number(raw?.discountPercent) || 0)),
    gstPercent: Math.max(0, Number(raw?.gstPercent) || 0),
    retailPrice: raw?.retailPrice !== undefined && raw?.retailPrice !== null && raw?.retailPrice !== "" ? Math.max(0, Math.round(Number(raw.retailPrice) || 0)) : undefined,
    trackInventory: raw?.trackInventory === undefined ? undefined : raw.trackInventory !== false,
    description: raw?.description ? String(raw.description) : undefined,
  };
}

const TAX_RULE_VALUES: PurchaseTaxRule[] = ['GST', 'IGST', 'NONE'];

/**
 * Builds the stored purchase document from a request body. Totals are always
 * recomputed here; the client's numbers are ignored.
 */
export function buildPurchaseFields(body: any) {
  const taxRule: PurchaseTaxRule = TAX_RULE_VALUES.includes(body.taxRule) ? body.taxRule : 'GST';
  const items = (Array.isArray(body.items) ? body.items : []).map(normalizePurchaseItem).filter((i: any) => i.productId && i.quantity > 0);
  const totals = purchaseTotals(items, {
    taxRule,
    additionalDiscount: Number(body.additionalDiscount) || 0,
    otherCost: Number(body.otherCost) || 0,
  });
  return {
    taxRule,
    items: items.map((i: any) => ({ ...i, totalCost: i.unitCost * i.quantity })),
    ...totals,
    totalAmount: totals.netAmount,
  };
}
