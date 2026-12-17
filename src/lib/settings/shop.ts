import { z } from 'zod';
import { messageSettingsSchema, type MessageSettings } from '@/lib/messages/events';
import { logoSchema, printLayoutSchema, type PrintLayout } from '@/lib/settings/print-layout';
import { loyaltyRulesSchema, type LoyaltyBalances, type LoyaltyRules } from '@/lib/offers/loyalty';
import { PAYMENT_METHODS, type PaymentMethodCode } from '@/lib/payment-methods';

/** Documents whose number prefix the shop can change. The running number itself always continues. */
export const NUMBER_SERIES = [
  { key: 'invoice', series: 'invoice', label: 'Invoice', prefix: 'INV' },
  { key: 'salesOrder', series: 'sales-order', label: 'Order', prefix: 'ORD' },
  { key: 'labJob', series: 'lab-job', label: 'Lab job', prefix: 'JOB' },
  { key: 'prescription', series: 'prescription', label: 'Prescription', prefix: 'RX' },
  { key: 'salesReturn', series: 'return', label: 'Sales return', prefix: 'RET' },
  { key: 'purchase', series: 'purchase', label: 'Purchase', prefix: 'PO' },
  { key: 'purchaseReturn', series: 'purchase-return', label: 'Purchase return', prefix: 'PR' },
  { key: 'expense', series: 'expense', label: 'Expense voucher', prefix: 'VN' },
  { key: 'voucher', series: 'voucher', label: 'Account voucher', prefix: 'AV' },
] as const;

/** Customer fields the shop can make compulsory on the customer form; name and mobile always are. */
export const CUSTOMER_REQUIRED_FIELDS = [
  { key: 'phone2', label: 'Mobile No 2' }, { key: 'email', label: 'Email' }, { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' }, { key: 'gender', label: 'Gender' }, { key: 'age', label: 'Age or date of birth' },
  { key: 'customerCategory', label: 'Customer category' },
] as const;

const barcodeLabelSchema = z.object({
  paper: z.enum(['A4', 'ROLL']),
  widthMm: z.number().min(15).max(100),
  heightMm: z.number().min(10).max(100),
  showShop: z.boolean(),
  showName: z.boolean(),
  price: z.enum(['MRP', 'SELLING', 'NONE']),
});
export type BarcodeLabelSettings = z.infer<typeof barcodeLabelSchema>;
export const DEFAULT_BARCODE_LABEL: BarcodeLabelSettings = { paper: 'A4', widthMm: 60, heightMm: 32, showShop: false, showName: true, price: 'MRP' };

/** Checks the settings on this page; anything else in the body is passed through. */
export const shopSettingsSchema = z.object({
  numberPrefixes: z.record(z.string(), z.string().trim().toUpperCase().regex(/^([A-Z0-9][A-Z0-9/-]{0,9})?$/, 'A prefix is up to 10 letters, numbers, - or /')),
  defaultDeliveryDays: z.number().int().min(0).max(90).nullable(),
  roundToRupeeDefault: z.boolean(),
  orderStage: z.boolean(),
  productGst: z.record(z.string(), z.number().min(0).max(100)),
  productHsn: z.record(z.string(), z.string().trim().regex(/^(\d{4}|\d{6}|\d{8})?$/, 'An HSN code is 4, 6 or 8 digits')),
  lineGstBy: z.enum(['ADMIN', 'ALL']),
  lowStockAlerts: z.boolean(),
  customerRequiredFields: z.array(z.enum(CUSTOMER_REQUIRED_FIELDS.map((f) => f.key) as [string, ...string[]])),
  invoiceTerms: z.string().max(1000).nullable(),
  prescriptionNote: z.string().max(500).nullable(),
  barcodeLabel: barcodeLabelSchema,
  printLayout: printLayoutSchema,
  logo: logoSchema,
  messages: messageSettingsSchema,
  loyalty: loyaltyRulesSchema,
  methodLedgers: z.object(Object.fromEntries(PAYMENT_METHODS.map((m) => [m, z.string().min(1)])) as Record<PaymentMethodCode, z.ZodString>).partial(),
}).partial().passthrough();

export interface ShopSettings {
  numberPrefixes?: Record<string, string> | null;
  /** New Invoice fills the delivery date this many days ahead; blank leaves it empty. */
  defaultDeliveryDays?: number | null;
  roundToRupeeDefault?: boolean | null;
  /** New Invoice can book an order first; it gets a bill number when the sale is confirmed. */
  orderStage?: boolean | null;
  /** GST % filled in on a new product, by product type. */
  productGst?: Record<string, number> | null;
  /** HSN code filled in on a new product, by product type; blank for none. */
  productHsn?: Record<string, string> | null;
  /** Who may change the GST % of a line on New Invoice; only an admin unless opened to all staff. */
  lineGstBy?: 'ADMIN' | 'ALL' | null;
  /** The dashboard lists products at or below their minimum stock; on unless switched off. */
  lowStockAlerts?: boolean | null;
  customerRequiredFields?: string[] | null;
  /** Printed at the foot of invoices and receipts. */
  invoiceTerms?: string | null;
  /** Printed at the foot of prescriptions. */
  prescriptionNote?: string | null;
  barcodeLabel?: BarcodeLabelSettings | null;
  /** What the invoice, receipt and prescription show. */
  printLayout?: PrintLayout | null;
  /** Small picture as a data URL. */
  logo?: string | null;
  /** Messages sent by themselves, and who the owner is. */
  messages?: MessageSettings | null;
  /** How customers earn and use loyalty points; set on Offers & Coupons. */
  loyalty?: LoyaltyRules | null;
  /** Written only by /api/offers/loyalty. */
  loyaltyBalances?: LoyaltyBalances | null;
  /** Ledger each payment method is posted to; unset ones use Cash or Bank. */
  methodLedgers?: Partial<Record<PaymentMethodCode, string>> | null;
}

/** Whether this person may bill a line at a GST % other than the product's. */
export const canChangeLineGst = (settings: Pick<ShopSettings, 'lineGstBy'> | null | undefined, role: string | null | undefined) =>
  role === 'ADMIN' || settings?.lineGstBy === 'ALL';
