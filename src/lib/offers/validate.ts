import type { OfferKind } from '@/types/offer';

/** Normalises and validates an offer record for the API. Returns the cleaned body or throws with a message. */
export function cleanOfferBody(raw: any, existing?: any) {
  const body = { ...(existing || {}), ...(raw || {}) };
  const kind: OfferKind = body.kind || 'DISCOUNT';
  if (!['DISCOUNT', 'COUPON', 'COMBO'].includes(kind)) throw new Error('Unknown offer kind');
  const name = String(body.name || '').trim();
  if (!name) throw new Error('Name is required');

  const pct = (v: unknown) => Math.min(100, Math.max(0, Number(v) || 0));
  const money = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));
  const out: Record<string, any> = {
    ...body,
    name,
    kind,
    description: body.description ? String(body.description).trim() : null,
    code: body.code ? String(body.code).trim().toUpperCase() : null,
    type: body.type === 'FLAT_AMOUNT' ? 'FLAT_AMOUNT' : 'PERCENTAGE',
    value: body.type === 'FLAT_AMOUNT' ? money(body.value) : pct(body.value),
    minOrderValue: money(body.minOrderValue),
    startDate: body.startDate || null,
    endDate: body.endDate || null,
    applicableProducts: Array.isArray(body.applicableProducts) ? body.applicableProducts.map(String) : [],
    applicableCategories: Array.isArray(body.applicableCategories) ? body.applicableCategories.map(String) : [],
    isActive: body.isActive ?? true,
  };
  delete out._id; delete out._type; delete out._rev; delete out._createdAt; delete out._updatedAt; delete out.id;

  if (kind === 'COUPON') {
    if (!out.code) throw new Error('A coupon needs a code');
    if (!/^[A-Z0-9-]{3,20}$/.test(out.code)) throw new Error('Coupon code: 3-20 letters, numbers or dashes');
    if (out.value <= 0) throw new Error('Coupon value must be greater than 0');
    out.customerPhone = body.customerPhone ? String(body.customerPhone).trim() : null;
    out.maxUses = body.maxUses == null || body.maxUses === '' ? null : Math.max(1, Math.floor(Number(body.maxUses) || 1));
    out.usedCount = Number(existing?.usedCount || 0);
  } else if (kind === 'COMBO') {
    const slots = Array.isArray(body.comboSlots) ? body.comboSlots.slice(0, 2) : [];
    if (slots.length !== 2) throw new Error('A combo needs two items');
    out.comboSlots = slots.map((s: any) => ({
      categoryIds: Array.isArray(s?.categoryIds) ? s.categoryIds.map(String) : [],
      brands: Array.isArray(s?.brands) ? s.brands.map((b: any) => String(b).trim()).filter(Boolean) : [],
      maxPrice: s?.maxPrice ? money(s.maxPrice) : null,
    }));
    out.discountHighPercent = pct(body.discountHighPercent);
    out.discountLowPercent = pct(body.discountLowPercent);
    const total = out.discountHighPercent + out.discountLowPercent;
    if (total <= 0 || total >= 200) throw new Error('Combo discounts must add up to more than 0% and less than 200%');
    out.value = 0; out.type = 'PERCENTAGE';
  } else {
    if (out.value <= 0) throw new Error('Discount value must be greater than 0');
  }
  return out;
}
