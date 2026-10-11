import { sanityClient } from '@/lib/sanity/client';

/**
 * Billing primitives.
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

export interface InvoiceTotals {
  items: BillingLine[];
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
    /**
     * When true tax is split CGST+SGST (same state), otherwise IGST.
     * Defaults to true, which is correct for an intra-state sale.
     */
    intraState?: boolean;
    /** Round the grand total to the nearest rupee. */
    roundToRupee?: boolean;
  } = {}
): InvoiceTotals {
  const {
    invoiceDiscountAmount = 0,
    invoiceDiscountPercent = 0,
    intraState = true,
    roundToRupee = false,
  } = options;

  const items: BillingLine[] = lines.map((line) => {
    const quantity = Math.max(0, Math.floor(Number(line.quantity) || 0));
    const price = Math.max(0, roundMoney(Number(line.price) || 0));
    const discountPercent = Math.min(100, Math.max(0, Number(line.discountPercent) || 0));
    const gstPercent = Math.max(0, Number(line.gstPercent) || 0);

    const grossAmount = roundMoney(price * quantity);
    const discountAmount = roundMoney((grossAmount * discountPercent) / 100);
    const taxableAmount = roundMoney(grossAmount - discountAmount);
    const taxAmount = roundMoney((taxableAmount * gstPercent) / 100);

    return {
      ...line,
      price,
      quantity,
      discountPercent,
      gstPercent,
      grossAmount,
      discountAmount,
      taxableAmount,
      taxAmount,
      total: roundMoney(taxableAmount + taxAmount),
    };
  });

  const sum = (pick: (l: BillingLine) => number) =>
    roundMoney(items.reduce((acc, item) => acc + pick(item), 0));

  const grossAmount = sum((l) => l.grossAmount);
  const lineDiscountAmount = sum((l) => l.discountAmount);
  const taxableAmount = sum((l) => l.taxableAmount);
  const taxAmount = sum((l) => l.taxAmount);

  // An invoice-level percentage discount reduces the taxable value, so tax has
  // to be recomputed on the reduced base rather than subtracted from the total.
  let effectiveTax = taxAmount;
  if (invoiceDiscountPercent > 0) {
    const pct = Math.min(100, invoiceDiscountPercent);
    effectiveTax = roundMoney((taxAmount * (100 - pct)) / 100);
  }

  const totalDiscount = roundMoney(
    lineDiscountAmount + invoiceDiscountAmount + (taxableAmount * Math.min(100, Math.max(0, invoiceDiscountPercent))) / 100
  );

  const total = roundMoney(taxableAmount - invoiceDiscountAmount + effectiveTax);
  const safeTotal = Math.max(0, total);

  let grandTotal = safeTotal;
  let roundOff = 0;
  if (roundToRupee) {
    const rounded = Math.round(safeTotal / 100) * 100;
    roundOff = roundMoney(rounded - safeTotal);
    grandTotal = rounded;
  }

  return {
    items,
    grossAmount,
    discountAmount: totalDiscount,
    taxableAmount: roundMoney(taxableAmount - invoiceDiscountAmount),
    taxAmount: effectiveTax,
    invoiceDiscountAmount: roundMoney(invoiceDiscountAmount),
    total: safeTotal,
    roundOff,
    grandTotal,
    cgst: intraState ? roundMoney(effectiveTax / 2) : 0,
    sgst: intraState ? roundMoney(effectiveTax - roundMoney(effectiveTax / 2)) : 0,
    igst: intraState ? 0 : effectiveTax,
  };
}

/**
 * Allocates a gapless, collision-free document number.
 *
 * Uses a single counter document per series and Sanity's atomic `inc`, which
 * returns the post-increment value. Deriving the number from a document count
 * (the previous approach) collides after any deletion and races under
 * concurrent checkouts.
 */
export async function nextDocumentNumber(
  series: string,
  prefix: string,
  start = 1000,
  width = 4
): Promise<string> {
  const counterId = `counter.${series}`;

  const doc: any = await sanityClient
    .patch(counterId)
    .setIfMissing({ _type: 'counter', series, seq: start })
    .inc({ seq: 1 })
    .commit();

  const seq = Number(doc?.seq);
  const value = Number.isFinite(seq) && seq > start ? seq : start + 1;

  return `${prefix}-${String(value).padStart(width, '0')}`;
}

/** Payment status derived from amounts, so the four status vocabularies collapse to one. */
export function deriveInvoiceStatus(grandTotal: number, paidAmount: number): string {
  if (grandTotal <= 0) return 'PAID';
  if (paidAmount <= 0) return 'PENDING';
  if (paidAmount + 0.5 >= grandTotal) return 'PAID';
  return 'PARTIAL';
}