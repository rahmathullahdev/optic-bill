/**
 * Loyalty point rules and their arithmetic. Safe to import from client
 * components; the owner sets the rules on Offers & Coupons. Money is in paise.
 */
import { z } from 'zod';

export const loyaltyRulesSchema = z.object({
  earnOn: z.boolean(),
  /** This many points for every `earnPer` paise of the bill total. */
  earnPoints: z.number().int().min(1, 'Give at least 1 point').max(1000, 'Give at most 1000 points'),
  earnPer: z.number().int().min(100, 'The amount spent must be at least ₹1'),
  /** Points can be used on New Invoice. */
  redeemOn: z.boolean(),
  /** What one point takes off a bill. */
  pointValue: z.number().int().min(1, 'A point must be worth something').max(1_000_000),
  /** Fewest points that can be used at once; 0 for no limit. */
  minPoints: z.number().int().min(0),
  /** Most of a bill that points can pay. */
  maxPercent: z.number().min(1, 'Points must be able to pay at least 1% of a bill').max(100, 'Points cannot pay more than 100% of a bill'),
  takeBackOnReturn: z.boolean(),
});
export type LoyaltyRules = z.infer<typeof loyaltyRulesSchema>;

export const DEFAULT_LOYALTY_RULES: LoyaltyRules = {
  earnOn: true, earnPoints: 1, earnPer: 10_000, redeemOn: false, pointValue: 100, minPoints: 0, maxPercent: 100, takeBackOnReturn: true,
};

/**
 * What the owner decided about points given before the rules could be set, when
 * every rupee earned a point. Points cannot be used until this is decided.
 */
export interface LoyaltyBalances { choice: 'KEPT' | 'DIVIDED'; by: number; at: string; byName?: string; customers: number; before: number; after: number }

/** The rule a bill earned its points by, kept on the bill so later changes to the rules do not touch it. */
export interface LoyaltyRate { points: number; per: number; value: number }

export const loyaltyRules = (settings: { loyalty?: Partial<LoyaltyRules> | null } | null | undefined): LoyaltyRules => {
  const parsed = loyaltyRulesSchema.safeParse({ ...DEFAULT_LOYALTY_RULES, ...(settings?.loyalty || {}) });
  return parsed.success ? parsed.data : DEFAULT_LOYALTY_RULES;
};

export const canUsePoints = (settings: { loyalty?: Partial<LoyaltyRules> | null; loyaltyBalances?: LoyaltyBalances | null } | null | undefined): boolean =>
  loyaltyRules(settings).redeemOn && !!settings?.loyaltyBalances;

export const rateOf = (r: LoyaltyRules): LoyaltyRate => ({ points: r.earnOn ? r.earnPoints : 0, per: r.earnPer, value: r.pointValue });

export const pointsFor = (rate: LoyaltyRate, amount: number): number => Math.floor(Math.max(0, amount) / rate.per) * rate.points;

const whole = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

/** A bill's own rule. Older bills gave a point per rupee, worth less once balances were divided. */
export function billPoints(invoice: any, balances: LoyaltyBalances | null | undefined): { rate: LoyaltyRate; redeemed: number; recorded: boolean } {
  const redeemed = whole(invoice?.loyaltyPointsRedeemed);
  if (invoice?.loyaltyRate) return { rate: invoice.loyaltyRate, redeemed, recorded: true };
  const by = balances?.choice === 'DIVIDED' ? balances.by : 1;
  return { rate: { points: 1, per: 100 * by, value: 0 }, redeemed: Math.floor(redeemed / by), recorded: false };
}

/**
 * What a sales return does to the customer's points: those earned on the goods
 * are taken back, and points spent on the bill come back in the same share.
 */
export function returnPoints(bill: ReturnType<typeof billPoints>, value: { total: number; before: number; after: number; everything: boolean }, takeBack: boolean): { takenBack: number; givenBack: number } {
  const spentShare = (returned: number) => (value.total > 0 ? Math.floor((bill.redeemed * Math.min(returned, value.total)) / value.total) : 0);
  return {
    takenBack: takeBack ? pointsFor(bill.rate, value.total - value.before) - pointsFor(bill.rate, value.total - value.after) : 0,
    givenBack: (value.everything ? bill.redeemed : spentShare(value.after)) - spentShare(value.before),
  };
}

const rs = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const describeEarning = (r: LoyaltyRules) => (r.earnOn ? `${r.earnPoints} point${r.earnPoints === 1 ? '' : 's'} for every ${rs(r.earnPer)} spent` : 'No points are given at the moment');
export const describeUse = (r: LoyaltyRules) => [
  `1 point = ${rs(r.pointValue)} off`,
  ...(r.minPoints > 1 ? [`at least ${r.minPoints} points at a time`] : []),
  ...(r.maxPercent < 100 ? [`up to ${r.maxPercent}% of a bill`] : []),
].join(', ');
