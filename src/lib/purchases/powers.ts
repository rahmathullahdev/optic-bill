import { powerTotal } from '@/lib/inventory/powers';
import type { PurchaseItemInput } from './totals';

/** A lens line entered by power must hold exactly as many lenses as its powers. */
export function powerProblem(items: PurchaseItemInput[]): string | null {
  const bad = items.find((i) => i.powers && powerTotal(i.powers) !== i.quantity * (i.unitFactor || 1));
  return bad ? `${bad.productName || 'A lens'}: the powers add up to ${powerTotal(bad.powers)}, but the quantity is ${bad.quantity * (bad.unitFactor || 1)}` : null;
}
