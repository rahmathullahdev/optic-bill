/**
 * Shared arithmetic for sales and purchase returns. Money is integer paise.
 */
import { itemTotals, PurchaseTaxRule } from "@/lib/purchases/totals";

export interface ReturnableLine {
  /** Stable key: productId, or productId + index when a product repeats */
  key: string;
  productId: string;
  productName: string;
  sku?: string;
  /** Quantity on the original bill */
  originalQty: number;
  /** Quantity already returned on earlier returns */
  returnedQty: number;
  /** Effective unit value (after line discount), paise */
  unitValue: number;
  trackInventory?: boolean;
  /** GST to add to the unit value; only purchase lines have it, sale values include GST. */
  gstPercent?: number;
}

export interface ReturnLineInput {
  productId: string;
  productName?: string;
  quantity: number;
  unitValue: number;
  trackInventory?: boolean;
  gstPercent?: number;
}

export const RETURN_REASONS = [
  { value: "DEFECTIVE", label: "Defective / damaged" },
  { value: "WRONG_ITEM", label: "Wrong item or power" },
  { value: "CUSTOMER_CHANGED_MIND", label: "Customer changed mind" },
  { value: "EXPIRED", label: "Expired" },
  { value: "OTHER", label: "Other" },
];

export const REFUND_METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "CARD", label: "Card" },
  { value: "CREDIT_NOTE", label: "Credit note / adjust later" },
];

export function remainingQty(line: ReturnableLine): number {
  return Math.max(0, line.originalQty - line.returnedQty);
}

export function returnTotal(lines: ReturnLineInput[]): number {
  return lines.reduce((sum, l) => sum + Math.max(0, Math.round(l.unitValue)) * Math.max(0, Math.floor(l.quantity)), 0);
}

/** GST of one returned purchase line, in paise. */
export const returnLineTax = (l: Pick<ReturnLineInput, "unitValue" | "quantity" | "gstPercent">): number =>
  Math.round((Math.max(0, Math.round(l.unitValue)) * Math.max(0, Math.floor(l.quantity)) * Math.max(0, Number(l.gstPercent) || 0)) / 100);

/**
 * Builds the returnable lines of a bill from its stored items and the
 * previously recorded returns against it.
 */
export function buildReturnableLines(
  items: Array<{ productId?: string; productName?: string; name?: string; sku?: string; quantity?: number; unitValue?: number; trackInventory?: boolean; gstPercent?: number }>,
  priorReturns: Array<{ items?: Array<{ productId?: string; quantity?: number }> }>
): ReturnableLine[] {
  const returnedByProduct: Record<string, number> = {};
  for (const r of priorReturns) {
    for (const it of r.items || []) {
      const id = String(it.productId || "");
      if (!id) continue;
      returnedByProduct[id] = (returnedByProduct[id] || 0) + (Number(it.quantity) || 0);
    }
  }
  const lines: ReturnableLine[] = [];
  items.forEach((it, idx) => {
    const productId = String(it.productId || "");
    if (!productId) return;
    const originalQty = Number(it.quantity) || 0;
    // Earlier returns are consumed by the first lines of the same product.
    const already = Math.min(originalQty, returnedByProduct[productId] || 0);
    returnedByProduct[productId] = (returnedByProduct[productId] || 0) - already;
    lines.push({
      key: `${productId}-${idx}`,
      productId,
      productName: it.productName || it.name || `Item ${productId}`,
      sku: it.sku,
      originalQty,
      returnedQty: already,
      unitValue: Math.max(0, Math.round(Number(it.unitValue) || 0)),
      trackInventory: it.trackInventory,
      gstPercent: it.gstPercent,
    });
  });
  return lines;
}

/** Validates requested return quantities against what is still returnable. */
export function validateReturnLines(requested: ReturnLineInput[], returnable: ReturnableLine[]): string | null {
  if (requested.length === 0) return "Select at least one item to return.";
  const remainingByProduct: Record<string, number> = {};
  for (const l of returnable) remainingByProduct[l.productId] = (remainingByProduct[l.productId] || 0) + remainingQty(l);
  for (const r of requested) {
    const qty = Math.floor(Number(r.quantity) || 0);
    if (qty <= 0) return "Return quantity must be at least 1.";
    const remaining = remainingByProduct[r.productId] ?? 0;
    if (qty > remaining) return `${r.productName || r.productId}: only ${remaining} can still be returned.`;
    remainingByProduct[r.productId] = remaining - qty;
  }
  return null;
}

export interface SourceLine {
  productId: string;
  productName?: string;
  sku?: string;
  quantity: number;
  unitValue: number;
  trackInventory?: boolean;
  gstPercent?: number;
}

/**
 * Invoice items AS STORED (embedded `items` or legacy `invoiceItem` docs) →
 * returnable source lines valued at what the customer paid for the line:
 * after the line discount and INCLUDING GST. Newer items carry `total`
 * (tax inclusive); legacy items carry a pre-tax `lineTotal` plus the tax
 * percentage, so the tax is added back unless the bill was tax inclusive.
 * Do not feed it the formatted lines of /api/invoices/[id] (their lineTotal
 * already includes tax for newer bills).
 */
export function invoiceItemsToLines(items: any[], taxMode?: string): SourceLine[] {
  return (items || []).map((it: any) => {
    const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    let lineValue: number;
    if (it.total !== undefined && it.total !== null && (it.taxAmount !== undefined || it.taxableAmount !== undefined)) {
      lineValue = Number(it.total) || 0;
    } else {
      const unit = Number(it.snapshotPrice ?? it.price ?? it.unitPrice ?? 0);
      const discountPct = Number(it.discountPercent ?? 0);
      const stored = Number(it.lineTotal ?? it.subtotal);
      const taxable = Number.isFinite(stored) && stored > 0 ? stored : Math.max(0, unit * qty * (1 - discountPct / 100) - (Number(it.discountAmount) || 0));
      const gst = Number(it.snapshotTaxPercent ?? it.gstPercent ?? 0);
      lineValue = taxMode === "INCLUSIVE" || taxMode === "NONE" ? taxable : taxable * (1 + gst / 100);
    }
    return {
      productId: String(it.productId || ""),
      productName: it.snapshotName || it.name || it.productName,
      sku: it.snapshotSku || it.sku || it.productSku,
      quantity: qty,
      unitValue: Math.max(0, Math.round(lineValue / qty)),
    };
  });
}

/** Purchase bill items → returnable source lines valued at the discounted, pre-tax cost, with the GST paid on them. */
export function purchaseItemsToLines(items: any[], taxRule?: PurchaseTaxRule): SourceLine[] {
  return (items || []).map((it: any) => {
    const qty = Number(it.quantity) || 0;
    const t = itemTotals({ productId: it.productId, quantity: qty, unitCost: Number(it.unitCost) || 0, discountPercent: it.discountPercent, gstPercent: it.gstPercent }, taxRule);
    return {
      productId: String(it.productId || ""),
      productName: it.productName,
      quantity: qty,
      unitValue: qty > 0 ? Math.round(t.taxable / qty) : 0,
      trackInventory: it.trackInventory,
      gstPercent: taxRule === "NONE" ? 0 : Number(it.gstPercent) || 0,
    };
  });
}
