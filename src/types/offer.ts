/**
 * One record type, three kinds (kept in the existing Offers & Coupons module):
 * - DISCOUNT: a sale on everything or on chosen products/categories, picked at checkout.
 * - COUPON:   a code the customer brings; optionally tied to one mobile number and limited in uses.
 * - COMBO:    two items bought together (e.g. lens + frame) get separate discounts on the
 *             higher- and lower-priced item, like the reference ERP's "offers".
 * Money is in paise, percentages 0-100.
 */
export type OfferKind = 'DISCOUNT' | 'COUPON' | 'COMBO';
export type OfferType = 'PERCENTAGE' | 'FLAT_AMOUNT';

export interface ComboSlot {
  /** Categories the item may belong to (empty = any). */
  categoryIds: string[];
  /** Brand names the item must match, case-insensitive (empty = any brand). */
  brands?: string[];
  /** Highest unit price (paise) the item may have (0/undefined = no cap). */
  maxPrice?: number | null;
}

export interface Offer {
  id: string;
  name: string;
  description?: string | null;
  kind: OfferKind;
  /** Coupon code (COUPON) or optional short code for a DISCOUNT. Stored upper-case. */
  code?: string | null;
  type: OfferType;
  value: number;
  minOrderValue: number;
  startDate?: string | null;
  endDate?: string | null;
  applicableProducts?: string[] | null;
  applicableCategories?: string[] | null;
  /** COUPON: only this customer's mobile may use it. */
  customerPhone?: string | null;
  /** COUPON: how many times it may be used in total (null = unlimited). */
  maxUses?: number | null;
  usedCount?: number;
  /** COMBO: the two items that must both be in the cart. */
  comboSlots?: [ComboSlot, ComboSlot] | ComboSlot[] | null;
  /** COMBO: discount on the higher-priced of the pair. */
  discountHighPercent?: number | null;
  /** COMBO: discount on the lower-priced of the pair. */
  discountLowPercent?: number | null;
  conditions?: any | null;
  /** 'BIRTHDAY' when the coupon was created automatically for a customer's birthday. */
  source?: 'BIRTHDAY' | 'BULK' | null;
  customerId?: string | null;
  /** Automatic coupons: the message that was sent and how. */
  message?: string | null;
  delivery?: { whatsapp?: string; email?: string; sentAt?: string; whatsappDetail?: string | null; emailDetail?: string | null } | null;
  isActive: boolean;
  /** Bills that used this coupon, when asked for with `?withOrders=1`. */
  orders?: { id: string; invoiceNumber: string; date: string }[];
  createdAt: string;
  updatedAt: string;
}

export type CreateOfferPayload = Omit<Partial<Offer>, 'id' | 'createdAt' | 'updatedAt'> & {
  name: string;
  kind: OfferKind;
};

export interface ValidateOfferResult {
  discountTotal: number;
  offer: Offer;
}

/** Older records have no kind: they are plain discounts. */
export const offerKind = (o: Pick<Offer, 'kind'> | null | undefined): OfferKind => o?.kind || 'DISCOUNT';
