export type PaymentStatus = "UNPAID" | "PARTIAL" | "PAID";
export type PaymentMethod = "CASH" | "CARD" | "UPI" | "BANK_TRANSFER";
export type OrderStatus = "DRAFT" | "COMPLETED" | "CANCELLED" | "REFUNDED" | "VOID";
export type DeliveryStatus = "PENDING" | "READY" | "DELIVERED";

import type { RxEye, RxPowerSnapshot } from "@/lib/prescriptions/power";
import type { Wearing } from "@/lib/prescriptions/wearing";
import type { TaxMode } from "@/lib/billing";

export interface ApiInvoiceLine {
  id: string;
  productId: string;
  productName?: string;
  productSku?: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  gstPercent?: number;
  discountPercent?: number;
  /** Flat part of the line discount (paise), without the percentage and combo parts. */
  flatDiscount?: number;
  /** Given free with the order. */
  nonChargeable?: boolean;
  /** Set on lens lines sold against a prescription (snapshot taken at checkout). */
  prescriptionId?: string;
  prescriptionNumber?: string;
  rxEyes?: RxEye[];
  rxPower?: RxPowerSnapshot;
  /** Frame fitting measurements for the lab. */
  wearing?: Wearing | null;
  hsnCode?: string;
  /** Sold by the box: pieces in it. */
  saleUnit?: "BOX";
  unitFactor?: number;
  /** Lens powers taken from stock, and the barcodes of the pieces sold. */
  powers?: Record<string, number>;
  unitBarcodes?: string[];
}

export interface ApiPayment {
  id?: string;
  invoiceId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  createdAt?: string;
}

import { Offer } from "./offer";

export interface ApiInvoice {
  id: string;
  invoiceNumber: string;
  /** ORDER until the sale is confirmed; then the order keeps its first number here. */
  saleStage?: "ORDER" | "SALE" | null;
  orderNumber?: string;
  requestId?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  /** The customer's current details, as the record API answers (lib/invoices/shape). */
  customer?: { id: string; name: string; fullName: string; phone: string; email: string; address: string; customerCode?: string } | null;
  createdBy: string;
  /** Names resolved by the list API for the salesperson / billing user columns. */
  salespersonName?: string | null;
  createdByName?: string | null;
  /** Total discount on the bill in paise (line + offer + coupon + cart), as stored at checkout. */
  discountAmount?: number;
  subtotal: number;
  taxTotal: number;
  discountTotal: number;
  /** Discount breakdown (paise), present on invoices created with the offers/coupons feature. */
  lineDiscountAmount?: number;
  comboDiscountAmount?: number;
  offerDiscountAmount?: number;
  couponDiscountAmount?: number;
  cartDiscountAmount?: number;
  /** Loyalty points used on the bill, and the discount they gave before GST. */
  loyaltyPointsRedeemed?: number;
  loyaltyDiscountAmount?: number;
  loyaltyPointsEarned?: number;
  couponCode?: string | null;
  offerName?: string | null;
  roundOff?: number;
  grandTotal: number;
  amountPaid: number;
  paidAmount?: number;
  balanceAmount?: number;
  /** Value of goods taken back on sales returns (paise) and the cash refunded for them. */
  returnedAmount?: number;
  refundedAmount?: number;
  hasReturns?: boolean;
  paymentStatus: PaymentStatus;
  deliveryStatus?: DeliveryStatus;
  status?: OrderStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  dueDate?: string;
  itemCount?: number;
  offerId?: string;
  offer?: Offer;
  lines?: ApiInvoiceLine[];
  items?: ApiInvoiceLine[];
  payments?: ApiPayment[];
  deliveryDate?: string;
  salespersonId?: string;
  prescriptionId?: string;
  /** How GST was applied on this bill (see TaxMode in lib/billing). */
  taxMode?: TaxMode;
  labJobIds?: string[];
  editHistory?: InvoiceEditEntry[];
  prescriptionHistory?: PrescriptionChange[];
}

interface InvoiceEditSide { items: { productId: string; name: string; quantity: number; price: number; total: number }[]; grandTotal: number; balanceAmount: number }
/** One change of a bill's items after checkout. */
export interface InvoiceEditEntry { editedAt: string; editedByName: string; reason?: string | null; dropped?: string[]; before: InvoiceEditSide; after: InvoiceEditSide }

interface PrescriptionSide { prescriptionId: string; prescriptionNumber?: string | null; power?: RxPowerSnapshot | null }
/** One change of the prescription a sold lens is made to. */
export interface PrescriptionChange { changedAt: string; changedByName: string; jobTicketNumber?: string | null; productName?: string | null; from: PrescriptionSide | null; to: PrescriptionSide }

/** Totals of a bill as it would be after an item edit. */
export interface InvoiceEditTotals { subtotal: number; discountTotal: number; taxTotal: number; grandTotal: number; amountPaid: number; balanceAmount: number; dropped: string[] }
export interface InvoiceEditItem { productId: string; quantity: number; discountPercent: number; discountAmount: number; nonChargeable: boolean }
