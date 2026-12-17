/**
 * Cart pricing shared by the POS screen (live preview) and the checkout API
 * (the authoritative calculation). Client- and server-safe: no Sanity imports.
 *
 * Order of application, matching the reference ERP:
 *   1. item discounts typed by staff (% and/or ₹ per line)
 *   2. combo offers (two items bought together, split discount on the pair)
 *   3. offer / coupon / cart discount, spread over the taxable base
 *   4. loyalty points the customer spends
 *   5. GST on what is left, then optional round-off to the rupee
 * All money is in paise.
 */
import { computeInvoiceTotals, type BillingLineInput, type InvoiceTotals, type TaxMode } from './billing';

/** Amounts here are paise, so every intermediate value is rounded to a whole paisa. */
const roundMoney = (v: number) => Math.round(Number(v) + Number.EPSILON);
import { offerKind, type Offer, type ComboSlot } from '@/types/offer';

export interface PricingLine extends BillingLineInput {
  categoryId?: string | null;
  brand?: string | null;
}

export interface CartDiscountInput {
  type: 'PERCENT' | 'AMOUNT';
  /** Percent (0-100) or paise. */
  value: number;
}

export interface ComboApplication {
  offerId: string;
  productIdA: string;
  productIdB: string;
}

export interface DiscountRules {
  /** Highest item discount staff may give, as % of the line (default 100). */
  maxLinePercent?: number | null;
  /** Highest cart discount staff may give, as % of the taxable total (default 100). */
  maxCartPercent?: number | null;
}

export interface LoyaltyInput {
  /** Points the customer wants to use. */
  points: number;
  /** Points the customer has. */
  balance: number;
  /** What one point takes off the bill total, in paise. */
  pointValue: number;
  minPoints?: number;
  maxPercent?: number;
  /** Use fewer points instead of refusing when they no longer fit (bill edits). */
  clamp?: boolean;
}

export interface PricingInput {
  lines: PricingLine[];
  /** DISCOUNT-kind offer chosen at checkout. */
  offer?: Offer | null;
  /** COUPON-kind offer resolved from the code the customer gave. */
  coupon?: Offer | null;
  /** Combo offers applied to pairs of lines; offers are looked up by id here. */
  combos?: ComboApplication[];
  comboOffers?: Offer[];
  cartDiscount?: CartDiscountInput | null;
  loyalty?: LoyaltyInput | null;
  roundToRupee?: boolean;
  /** GST on top of prices (default), inside them, or none at all. */
  taxMode?: TaxMode | null;
  rules?: DiscountRules | null;
  /** Phone of the customer on the bill, for coupons tied to one customer. */
  customerPhone?: string | null;
  now?: Date;
}

export interface PricingBreakdown {
  lineDiscount: number;
  comboDiscount: number;
  offerDiscount: number;
  couponDiscount: number;
  cartDiscount: number;
  /** Loyalty points, before GST: the total falls by the full value of the points. */
  pointsDiscount: number;
  totalDiscount: number;
  roundOff: number;
}

export interface PricingResult {
  totals: InvoiceTotals;
  breakdown: PricingBreakdown;
  /** Loyalty points used, and the most that could be. */
  points: { used: number; max: number };
  /** Combo discount per product id, so the invoice can show it on the line. */
  comboByProduct: Record<string, number>;
  /** Hard problems: checkout must be refused while any exist. */
  errors: string[];
}

const pct = (v: unknown) => Math.min(100, Math.max(0, Number(v) || 0));
const money = (v: unknown) => Math.max(0, roundMoney(Number(v) || 0));
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();
const phoneKey = (v: unknown) => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d;
};

/** Is the offer usable right now (active and inside its dates)? */
export function offerIsLive(offer: Offer | null | undefined, now = new Date()): boolean {
  if (!offer || offer.isActive === false) return false;
  if (offer.startDate && new Date(offer.startDate).getTime() > now.getTime()) return false;
  if (offer.endDate) {
    const end = new Date(offer.endDate);
    end.setHours(23, 59, 59, 999);
    if (end.getTime() < now.getTime()) return false;
  }
  return true;
}

/** Does a cart line fit one slot of a combo? */
export function lineMatchesSlot(line: PricingLine, slot: ComboSlot | undefined): boolean {
  if (!slot) return false;
  const cats = (slot.categoryIds || []).map(String);
  if (cats.length) {
    const id = String(line.categoryId ?? '');
    const short = id.replace(/^category\./, '');
    if (!cats.includes(id) && !cats.includes(short) && !cats.includes(`category.${short}`)) return false;
  }
  const brands = (slot.brands || []).map(norm).filter(Boolean);
  if (brands.length && !brands.includes(norm(line.brand))) return false;
  if (slot.maxPrice && Number(slot.maxPrice) > 0 && Number(line.price) > Number(slot.maxPrice)) return false;
  return true;
}

/** All (lineA, lineB) pairs in the cart that satisfy a combo offer, best (highest value) first. */
export function eligibleComboPairs(offer: Offer, lines: PricingLine[]): { a: PricingLine; b: PricingLine }[] {
  const slots = (offer.comboSlots || []) as ComboSlot[];
  if (slots.length < 2) return [];
  const pairs: { a: PricingLine; b: PricingLine }[] = [];
  for (const a of lines) {
    if (!lineMatchesSlot(a, slots[0])) continue;
    for (const b of lines) {
      if (b.productId === a.productId) continue;
      if (!lineMatchesSlot(b, slots[1])) continue;
      if (pairs.some((p) => (p.a.productId === b.productId && p.b.productId === a.productId))) continue;
      pairs.push({ a, b });
    }
  }
  return pairs.sort((x, y) => (y.a.price + y.b.price) - (x.a.price + x.b.price));
}

/** Discount a combo gives on a pair: higher-priced unit gets the "high" %, the other the "low" %. */
export function comboDiscountForPair(offer: Offer, a: PricingLine, b: PricingLine): { [productId: string]: number } {
  const [high, low] = a.price >= b.price ? [a, b] : [b, a];
  const unit = (l: PricingLine) => money(l.price) * Math.max(1, Math.floor(Number(l.quantity) || 1));
  return {
    [high.productId]: roundMoney((unit(high) * pct(offer.discountHighPercent)) / 100),
    [low.productId]: roundMoney((unit(low) * pct(offer.discountLowPercent)) / 100),
  };
}

/** Taxable base of the lines an offer applies to (after item + combo discounts). */
function eligibleBase(offer: Offer, lines: BillingLineInput[], taxableOf: (l: BillingLineInput) => number) {
  const products = (offer.applicableProducts || []).map(String);
  const cats = (offer.applicableCategories || []).map(String);
  if (!products.length && !cats.length) return roundMoney(lines.reduce((s, l) => s + taxableOf(l), 0));
  return roundMoney(
    lines.reduce((s, l) => {
      const pl = l as PricingLine;
      const cid = String(pl.categoryId ?? '');
      const short = cid.replace(/^category\./, '');
      const hit =
        products.includes(String(l.productId)) ||
        (cid && (cats.includes(cid) || cats.includes(short) || cats.includes(`category.${short}`)));
      return hit ? s + taxableOf(l) : s;
    }, 0)
  );
}

export function computePricing(input: PricingInput): PricingResult {
  const errors: string[] = [];
  const now = input.now || new Date();
  const rules = input.rules || {};
  const maxLine = rules.maxLinePercent == null ? 100 : pct(rules.maxLinePercent);
  const maxCart = rules.maxCartPercent == null ? 100 : pct(rules.maxCartPercent);

  // 1. staff item discounts, checked against the rule
  const lines: PricingLine[] = input.lines.map((l) => ({
    ...l,
    price: money(l.price),
    quantity: Math.max(0, Math.floor(Number(l.quantity) || 0)),
    discountPercent: pct(l.discountPercent),
    discountAmount: money(l.discountAmount),
  }));
  let lineDiscount = 0;
  for (const l of lines) {
    const gross = roundMoney(l.price * l.quantity);
    const given = Math.min(gross, roundMoney(roundMoney((gross * (l.discountPercent || 0)) / 100) + (l.discountAmount || 0)));
    lineDiscount = roundMoney(lineDiscount + given);
    if (gross > 0 && maxLine < 100 && given > roundMoney((gross * maxLine) / 100) + 0.5) {
      errors.push(`Item discount on ${l.name || l.productId} exceeds the allowed ${maxLine}%`);
    }
  }

  // 2. combo offers: extra flat discount on the two lines of each applied pair
  const comboByProduct: Record<string, number> = {};
  const used = new Set<string>();
  let comboDiscount = 0;
  for (const app of input.combos || []) {
    const offer = (input.comboOffers || []).find((o) => String(o.id) === String(app.offerId));
    if (!offer || offerKind(offer) !== 'COMBO') { errors.push('Combo offer not found'); continue; }
    if (!offerIsLive(offer, now)) { errors.push(`Offer "${offer.name}" is not active`); continue; }
    const a = lines.find((l) => l.productId === String(app.productIdA));
    const b = lines.find((l) => l.productId === String(app.productIdB));
    if (!a || !b || a === b) { errors.push(`Offer "${offer.name}": both items must be in the cart`); continue; }
    if (used.has(a.productId) || used.has(b.productId)) { errors.push(`Offer "${offer.name}": an item is already in another combo`); continue; }
    const slots = (offer.comboSlots || []) as ComboSlot[];
    const fits = (lineMatchesSlot(a, slots[0]) && lineMatchesSlot(b, slots[1])) || (lineMatchesSlot(b, slots[0]) && lineMatchesSlot(a, slots[1]));
    if (!fits) { errors.push(`Offer "${offer.name}" does not apply to ${a.name || a.productId} + ${b.name || b.productId}`); continue; }
    const split = comboDiscountForPair(offer, a, b);
    for (const [pid, amt] of Object.entries(split)) {
      const line = lines.find((l) => l.productId === pid)!;
      const gross = roundMoney(line.price * line.quantity);
      const room = Math.max(0, roundMoney(gross - Math.min(gross, roundMoney(roundMoney((gross * (line.discountPercent || 0)) / 100) + (line.discountAmount || 0)))));
      const give = Math.min(room, amt);
      line.discountAmount = roundMoney((line.discountAmount || 0) + give);
      comboByProduct[pid] = roundMoney((comboByProduct[pid] || 0) + give);
      comboDiscount = roundMoney(comboDiscount + give);
    }
    used.add(a.productId); used.add(b.productId);
  }

  // taxable base after item + combo discounts (what offers/coupons/cart discount act on)
  const taxableOf = (l: BillingLineInput) => {
    const gross = roundMoney(money(l.price) * Math.max(0, Math.floor(Number(l.quantity) || 0)));
    const disc = Math.min(gross, roundMoney(roundMoney((gross * pct(l.discountPercent)) / 100) + money(l.discountAmount)));
    return roundMoney(gross - disc);
  };
  const base = roundMoney(lines.reduce((s, l) => s + taxableOf(l), 0));
  let remaining = base;

  // 3a. offer (sale)
  let offerDiscount = 0;
  if (input.offer) {
    const o = input.offer;
    if (offerKind(o) !== 'DISCOUNT') errors.push(`"${o.name}" is not a discount offer`);
    else if (!offerIsLive(o, now)) errors.push(`Offer "${o.name}" is not active`);
    else if (base < money(o.minOrderValue)) errors.push(`Offer "${o.name}" needs a minimum order of ₹${(money(o.minOrderValue) / 100).toFixed(2)}`);
    else {
      const elig = eligibleBase(o, lines, taxableOf);
      if (elig <= 0) errors.push(`No items in the cart qualify for "${o.name}"`);
      else offerDiscount = Math.min(elig, o.type === 'PERCENTAGE' ? roundMoney((elig * pct(o.value)) / 100) : money(o.value));
    }
    remaining = roundMoney(remaining - offerDiscount);
  }

  // 3b. coupon
  let couponDiscount = 0;
  if (input.coupon) {
    const c = input.coupon;
    if (offerKind(c) !== 'COUPON') errors.push(`"${c.code || c.name}" is not a coupon`);
    else if (!offerIsLive(c, now)) errors.push(`Coupon ${c.code} has expired or is inactive`);
    else if (c.maxUses != null && Number(c.maxUses) > 0 && Number(c.usedCount || 0) >= Number(c.maxUses)) errors.push(`Coupon ${c.code} has already been used`);
    else if (c.customerPhone && phoneKey(c.customerPhone) !== phoneKey(input.customerPhone)) errors.push(`Coupon ${c.code} belongs to another customer (mobile ending ${phoneKey(c.customerPhone).slice(-4)})`);
    else if (base < money(c.minOrderValue)) errors.push(`Coupon ${c.code} needs a minimum order of ₹${(money(c.minOrderValue) / 100).toFixed(2)}`);
    else {
      const elig = eligibleBase(c, lines, taxableOf);
      if (elig <= 0) errors.push(`No items in the cart qualify for coupon ${c.code}`);
      else couponDiscount = Math.min(remaining, elig, c.type === 'PERCENTAGE' ? roundMoney((elig * pct(c.value)) / 100) : money(c.value));
    }
    remaining = roundMoney(remaining - couponDiscount);
  }

  // 3c. cart discount typed by staff, checked against the rule
  let cartDiscount = 0;
  if (input.cartDiscount && Number(input.cartDiscount.value) > 0) {
    const cd = input.cartDiscount;
    cartDiscount = cd.type === 'PERCENT' ? roundMoney((remaining * pct(cd.value)) / 100) : Math.min(remaining, money(cd.value));
    if (base > 0 && maxCart < 100 && cartDiscount > roundMoney((base * maxCart) / 100) + 0.5) {
      errors.push(`Cart discount exceeds the allowed ${maxCart}%`);
    }
  }

  const totalsAfter = (invoiceDiscountAmount: number) => computeInvoiceTotals(lines, {
    invoiceDiscountAmount,
    roundToRupee: !!input.roundToRupee,
    taxMode: input.taxMode || 'EXCLUSIVE',
  });
  const otherDiscounts = roundMoney(offerDiscount + couponDiscount + cartDiscount);
  let totals = totalsAfter(otherDiscounts);

  // 3d. loyalty points: worth their full value off the total, so the part of it
  // that is GST is left out of the discount on the taxable base.
  let pointsDiscount = 0;
  const points = { used: 0, max: 0 };
  if (input.loyalty) {
    const l = input.loyalty;
    const asked = Math.max(0, Math.floor(Number(l.points) || 0));
    const limit = Math.floor(Math.floor((totals.total * (l.maxPercent ?? 100)) / 100) / l.pointValue);
    points.max = Math.max(0, Math.min(Math.floor(Number(l.balance) || 0), limit));
    points.used = Math.min(asked, points.max);
    if (asked && !l.clamp) {
      if (asked > l.balance) errors.push(`The customer has only ${Math.max(0, Math.floor(l.balance))} loyalty points`);
      else if (asked > limit) errors.push(`At most ${Math.max(0, limit)} loyalty points can be used on this bill`);
      else if (asked < (l.minPoints || 0)) errors.push(`At least ${l.minPoints} loyalty points must be used at a time`);
    }
    if (points.used > 0) {
      const left = Math.max(0, base - otherDiscounts);
      const target = totals.total - points.used * l.pointValue;
      const guess = roundMoney((points.used * l.pointValue * left) / totals.total);
      // GST is rounded line by line, so the neighbouring amounts are tried for the exact total.
      let miss = Infinity;
      for (const step of [0, 1, -1, 2, -2, 3, -3]) {
        const discount = Math.min(left, Math.max(0, guess + step));
        const tried = totalsAfter(roundMoney(otherDiscounts + discount));
        if (Math.abs(tried.total - target) >= miss) continue;
        miss = Math.abs(tried.total - target);
        pointsDiscount = discount;
        totals = tried;
        if (!miss) break;
      }
    }
  }

  return {
    totals,
    breakdown: {
      lineDiscount,
      comboDiscount,
      offerDiscount,
      couponDiscount,
      cartDiscount,
      pointsDiscount,
      totalDiscount: totals.discountAmount,
      roundOff: totals.roundOff,
    },
    points,
    comboByProduct,
    errors,
  };
}
