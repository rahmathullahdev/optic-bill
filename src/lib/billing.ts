/**
 * Billing primitives (client- and server-safe; no Sanity imports).
 *
 * UNIT CONVENTION: every monetary value in this codebase — product prices,
 * invoice line totals, payments, offer values — is stored in MINOR UNITS
 * (paise). `ProductForm` multiplies the entered rupee amount by 100 on save,
 * and `formatCurrency` divides by 100 on display. Anything that renders a raw
 * number without dividing by 100 will print 100x too much, which is exactly the
 * bug in the thermal receipt and the PDF route.
 */

/** Rounds to the nearest paisa, avoiding float drift on repeated arithmetic. */
export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/** Amounts on a bill are whole paise: a fraction would stay due after a full payment. */
const wholePaise = (paise: number): number => Math.round(Number(paise) + Number.EPSILON);

/** Rupees (as typed by a human) -> paise. */
export function toCents(rupees: number): number {
  return Math.round((Number(rupees) || 0) * 100);
}

/** Paise -> a display string in rupees, e.g. 123456 -> "1,234.56". */
export function formatMoney(cents: number): string {
  const safe = Number.isFinite(Number(cents)) ? Number(cents) : 0;
  return (safe / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export interface BillingLineInput {
  productId: string;
  name?: string;
  /** Price in paise. */
  price: number;
  quantity: number;
  /** Percentage discount, 0-100. */
  discountPercent?: number;
  /** Flat discount in paise on the whole line, applied after the percentage. */
  discountAmount?: number;
  /** GST rate as a percentage, e.g. 18. */
  gstPercent?: number;
  /** HSN/SAC code for the GST return. */
  hsnCode?: string;
}

export interface BillingLine extends BillingLineInput {
  /** price * quantity, before discount. */
  grossAmount: number;
  discountAmount: number;
  /** grossAmount - discountAmount */
  taxableAmount: number;
  taxAmount: number;
  /** taxableAmount + taxAmount */
  total: number;
}

/**
 * How GST relates to the product's selling price:
 *   EXCLUSIVE — GST is added on top of the price (default).
 *   INCLUSIVE — the price already contains GST; tax is backed out of it.
 *   NONE      — no GST on this bill (unregistered dealer / exempt sale).
 */
export type TaxMode = 'EXCLUSIVE' | 'INCLUSIVE' | 'NONE';
export const TAX_MODES: { value: TaxMode; label: string; hint: string }[] = [
  { value: 'EXCLUSIVE', label: 'Exclude (GST added on top)', hint: 'Tax is added to the item price.' },
  { value: 'INCLUSIVE', label: 'Include (price includes GST)', hint: 'Tax is already inside the item price.' },
  { value: 'NONE', label: 'Not applicable', hint: 'No GST is charged on this bill.' },
];
export function normalizeTaxMode(value: unknown): TaxMode {
  const v = String(value ?? '').toUpperCase();
  return v === 'INCLUSIVE' || v === 'NONE' ? v : 'EXCLUSIVE';
}

export interface InvoiceTotals {
  items: BillingLine[];
  taxMode: TaxMode;
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  /** Additional flat discount applied after per-line discounts, in paise. */
  invoiceDiscountAmount: number;
  total: number;
  roundOff: number;
  grandTotal: number;
  cgst: number;
  sgst: number;
  igst: number;
}

/**
 * Builds invoice lines and totals entirely on the server.
 *
 * The browser is never trusted for money: it sends product ids, quantities and
 * requested discounts, and prices/tax are resolved from the product record here.
 */
export function computeInvoiceTotals(
  lines: BillingLineInput[],
  options: {
    /** Extra flat discount in paise, already validated by the caller. */
    invoiceDiscountAmount?: number;
    /** Percentage discount applied across the invoice, 0-100. */
    invoiceDiscountPercent?: number;
    /** When true tax is split CGST+SGST (same state), otherwise IGST. */
    intraState?: boolean;
    /** Round the grand total to the nearest rupee. */
    roundToRupee?: boolean;
    /** Whether prices carry GST on top, inside, or not at all (see TaxMode). */
    taxMode?: TaxMode;
  } = {}
): InvoiceTotals {
  const {
    invoiceDiscountAmount = 0,
    invoiceDiscountPercent = 0,
    intraState = true,
    roundToRupee = false,
  } = options;
  const taxMode = normalizeTaxMode(options.taxMode);

  const items: BillingLine[] = lines.map((line) => {
    const quantity = Math.max(0, Math.floor(Number(line.quantity) || 0));
    const price = Math.max(0, wholePaise(Number(line.price) || 0));
    const discountPercent = Math.min(100, Math.max(0, Number(line.discountPercent) || 0));
    const gstPercent = taxMode === 'NONE' ? 0 : Math.max(0, Number(line.gstPercent) || 0);

    const grossAmount = wholePaise(price * quantity);
    const flatLineDiscount = Math.max(0, wholePaise(Number(line.discountAmount) || 0));
    const discountAmount = Math.min(
      grossAmount,
      wholePaise(wholePaise((grossAmount * discountPercent) / 100) + flatLineDiscount)
    );
    const taxableAmount = Math.max(0, wholePaise(grossAmount - discountAmount));
    return {
      ...line,
      price,
      quantity,
      discountPercent,
      gstPercent,
      grossAmount,
      discountAmount,
      taxableAmount,
      taxAmount: 0,
      total: 0,
    };
  });

  const sum = (pick: (l: BillingLine) => number) =>
    wholePaise(items.reduce((acc, item) => acc + pick(item), 0));

  const grossAmount = sum((l) => l.grossAmount);
  const lineDiscountAmount = sum((l) => l.discountAmount);
  const baseTaxable = sum((l) => l.taxableAmount);

  // Apply invoice-level discount proportionally to each line's taxable base so
  // GST is recomputed on the reduced taxable value (compliant for flat/offer discounts).
  const pct = Math.min(100, Math.max(0, Number(invoiceDiscountPercent) || 0));
  const pctDiscountAmount = wholePaise((baseTaxable * pct) / 100);
  const flatDiscountAmount = Math.max(0, wholePaise(Number(invoiceDiscountAmount) || 0));
  const requestedInvoiceDiscount = wholePaise(pctDiscountAmount + flatDiscountAmount);
  const effectiveInvoiceDiscount = Math.min(baseTaxable, requestedInvoiceDiscount);

  let allocated = 0;
  items.forEach((item, idx) => {
    const share =
      baseTaxable > 0 ? wholePaise((effectiveInvoiceDiscount * item.taxableAmount) / baseTaxable) : 0;
    const isLast = idx === items.length - 1;
    const allocation = isLast
      ? wholePaise(effectiveInvoiceDiscount - allocated)
      : Math.min(item.taxableAmount, share);
    allocated = wholePaise(allocated + allocation);
    const net = Math.max(0, wholePaise(item.taxableAmount - allocation));
    const rate = Number(item.gstPercent) || 0;
    if (taxMode === 'INCLUSIVE') {
      // The discounted price already contains GST: back the tax out of it.
      item.taxableAmount = wholePaise(net / (1 + rate / 100));
      item.taxAmount = wholePaise(net - item.taxableAmount);
      item.total = net;
    } else {
      item.taxableAmount = net;
      item.taxAmount = wholePaise((net * rate) / 100);
      item.total = wholePaise(net + item.taxAmount);
    }
  });

  const taxableAmount = sum((l) => l.taxableAmount);
  const taxAmount = sum((l) => l.taxAmount);
  const totalDiscount = wholePaise(lineDiscountAmount + effectiveInvoiceDiscount);
  const safeTotal = Math.max(0, wholePaise(taxableAmount + taxAmount));

  let grandTotal = safeTotal;
  let roundOff = 0;
  if (roundToRupee) {
    const rounded = Math.round(safeTotal / 100) * 100;
    roundOff = wholePaise(rounded - safeTotal);
    grandTotal = rounded;
  }

  const cgst = intraState ? wholePaise(taxAmount / 2) : 0;
  const sgst = intraState ? wholePaise(taxAmount - cgst) : 0;

  return {
    items,
    taxMode,
    grossAmount,
    discountAmount: totalDiscount,
    taxableAmount,
    taxAmount,
    invoiceDiscountAmount: effectiveInvoiceDiscount,
    total: safeTotal,
    roundOff,
    grandTotal,
    cgst,
    sgst,
    igst: intraState ? 0 : taxAmount,
  };
}

/** Payment status derived from amounts, so the four status vocabularies collapse to one. */
/**
 * What an invoice still owes once sales returns are taken into account:
 * goods returned reduce the bill, cash refunded reduces what counts as paid.
 */
export function invoiceBalance(inv: { grandTotal?: number; paidAmount?: number; amountPaid?: number; returnedAmount?: number; refundedAmount?: number }): number {
  const grand = Number(inv.grandTotal) || 0;
  const paid = Number(inv.paidAmount ?? inv.amountPaid ?? 0) || 0;
  const returned = Number(inv.returnedAmount) || 0;
  const refunded = Number(inv.refundedAmount) || 0;
  return Math.max(0, roundMoney(grand - returned - (paid - refunded)));
}

export function deriveInvoiceStatus(grandTotal: number, paidAmount: number): string {
  if (grandTotal <= 0) return 'PAID';
  if (paidAmount <= 0) return 'PENDING';
  if (paidAmount + 0.5 >= grandTotal) return 'PAID';
  return 'PARTIAL';
}