import { formatDioptre, type RxPowerSnapshot } from '@/lib/prescriptions/power';

/**
 * Lens stock by power. A lens product keeps `powerStock`, a count per power,
 * beside its total stock; products without it are stocked by total only.
 * Keys are valid field names: p_m0200_m0050 is SPH -2.00 CYL -0.50, and a
 * third part is the addition.
 */
export interface LensPower { sph: number; cyl: number; add?: number | null }

const part = (v: number) => `${v < 0 ? 'm' : 'p'}${String(Math.round(Math.abs(v) * 100)).padStart(4, '0')}`;
const unpart = (s: string) => (s[0] === 'm' ? -1 : 1) * (Number(s.slice(1)) / 100) || 0;
const number = (v: unknown) => { const n = parseFloat(String(v ?? '').replace('\u2212', '-')); return Number.isFinite(n) ? n : 0; };

/** Writes a power in minus-cylinder form, so -1.00 / +0.50 and -0.50 / -0.50 are the same stock. */
export function powerKey(p: { sph?: unknown; cyl?: unknown; add?: unknown }): string {
  let sph = number(p.sph), cyl = number(p.cyl);
  if (cyl > 0) { sph += cyl; cyl = -cyl; }
  const add = number(p.add);
  return `p_${part(sph)}_${part(cyl)}${add ? `_${part(add)}` : ''}`;
}

export function parsePowerKey(key: string): LensPower {
  const [, sph, cyl, add] = key.split('_');
  return { sph: unpart(sph || 'p0'), cyl: unpart(cyl || 'p0'), add: add ? unpart(add) : null };
}

export const isPowerKey = (key: string) => /^p(_[mp]\d{4}){2,3}$/.test(key);

export function powerLabel(key: string): string {
  const p = parsePowerKey(key);
  return `${p.sph ? formatDioptre(p.sph) : '0.00'} / ${p.cyl ? formatDioptre(p.cyl) : '0.00'}${p.add ? ` Add ${formatDioptre(p.add)}` : ''}`;
}

export type PowerQty = Record<string, number>;
export const hasPowerStock = (product: any): boolean => !!product?.powerStock && Object.keys(product.powerStock).length > 0;
export const powerTotal = (powers: PowerQty | null | undefined) => Object.values(powers || {}).reduce((s, q) => s + (Number(q) || 0), 0);

export function cleanPowers(raw: unknown): PowerQty | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: PowerQty = {};
  for (const [k, q] of Object.entries(raw as Record<string, unknown>)) if (isPowerKey(k) && Number(q) > 0) out[k] = Math.round(Number(q));
  return Object.keys(out).length ? out : undefined;
}

/** The powers a prescription line takes from stock: the quantity shared between the eyes it is for. */
export function powersFromRx(rx: RxPowerSnapshot, quantity: number, withAdd: boolean): PowerQty | string {
  const eyes = [rx.right, rx.left].filter(Boolean) as NonNullable<RxPowerSnapshot['right']>[];
  if (!eyes.length) return 'The prescription has no power for the chosen eye';
  if (quantity % eyes.length) return `Use an even quantity: one lens for each eye`;
  const out: PowerQty = {};
  for (const eye of eyes) {
    const key = powerKey({ sph: eye.sph, cyl: eye.cyl, add: withAdd ? eye.add : null });
    out[key] = (out[key] || 0) + quantity / eyes.length;
  }
  return out;
}

/** Takes part of a line's powers back, for a partial return. */
export function takePowers(powers: PowerQty | undefined, quantity: number): PowerQty | undefined {
  if (!powers) return undefined;
  const out: PowerQty = {};
  let left = quantity;
  for (const [k, q] of Object.entries(powers)) { const n = Math.min(left, q); if (n > 0) out[k] = n; left -= n; }
  return Object.keys(out).length ? out : undefined;
}

/** The change from one set of powers to another: a sale goes from the line's powers to none, a purchase the other way. */
export function powerChange(before: PowerQty | undefined, after: PowerQty | undefined): PowerQty | undefined {
  const out: PowerQty = {};
  for (const k of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    const d = (after?.[k] || 0) - (before?.[k] || 0);
    if (d) out[k] = d;
  }
  return Object.keys(out).length ? out : undefined;
}
