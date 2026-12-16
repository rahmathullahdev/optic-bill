export type PaymentStatus = "UNPAID" | "PARTIAL" | "PAID";
export type PaymentMethod = "CASH" | "CARD" | "UPI" | "BANK_TRANSFER";
export type OrderStatus = "DRAFT" | "COMPLETED" | "CANCELLED" | "REFUNDED" | "VOID";
export type DeliveryStatus = "PENDING" | "READY" | "DELIVERED";

import type { RxEye, RxPowerSnapshot } from "@/lib/prescriptions/power";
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
  /** Set on lens lines sold against a prescription (snapshot taken at checkout). */
  prescriptionId?: string;
  prescriptionNumber?: string;
  rxEyes?: RxEye[];
  rxPower?: RxPowerSnapshot;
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
  requestId?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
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
}
