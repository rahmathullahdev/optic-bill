/**
 * The flat part of a stored line's discount. Invoice lines keep one combined
 * `discountAmount` (percentage + flat + combo share), so re-pricing a saved
 * line from it directly would count the percentage and the combo twice.
 */
export function flatLineDiscount(line: { price?: number; unitPrice?: number; quantity?: number; discountPercent?: number; discountAmount?: number }, comboShare = 0): number {
  const gross = (Number(line.price ?? line.unitPrice) || 0) * (Number(line.quantity) || 0);
  const percentPart = Math.round((gross * (Number(line.discountPercent) || 0)) / 100);
  return Math.max(0, Math.round((Number(line.discountAmount) || 0) - percentPart - (Number(comboShare) || 0)));
}
