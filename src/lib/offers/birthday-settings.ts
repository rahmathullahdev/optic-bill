/**
 * Birthday-offer settings and pure helpers. Safe to import from client
 * components (no database access); the daily run lives in ./birthday.ts.
 */
export interface BirthdayOfferSettings {
  enabled: boolean;
  type: 'PERCENTAGE' | 'FLAT_AMOUNT';
  /** Percent (0-100) or paise. */
  value: number;
  /** Paise. */
  minOrderValue: number;
  /** Send the coupon this many days before the birthday (0 = on the day). */
  daysBefore: number;
  /** Coupon stays valid this many days after the birthday. */
  daysAfter: number;
  /** Placeholders: {name} {code} {discount} {validUntil} {store} */
  message: string;
  sendWhatsApp: boolean;
  sendEmail: boolean;
}

export const DEFAULT_BIRTHDAY_MESSAGE =
  'Happy Birthday {name}! 🎂 {store} wishes you a wonderful day. Enjoy {discount} off on your next purchase with code {code}, valid till {validUntil}.';

export const DEFAULT_BIRTHDAY_SETTINGS: BirthdayOfferSettings = {
  enabled: false,
  type: 'PERCENTAGE',
  value: 10,
  minOrderValue: 0,
  daysBefore: 0,
  daysAfter: 7,
  message: DEFAULT_BIRTHDAY_MESSAGE,
  sendWhatsApp: true,
  sendEmail: true,
};

export function normaliseBirthdaySettings(raw: Partial<BirthdayOfferSettings> | null | undefined): BirthdayOfferSettings {
  const s = { ...DEFAULT_BIRTHDAY_SETTINGS, ...(raw || {}) };
  s.type = s.type === 'FLAT_AMOUNT' ? 'FLAT_AMOUNT' : 'PERCENTAGE';
  s.value = s.type === 'PERCENTAGE' ? Math.min(100, Math.max(0, Number(s.value) || 0)) : Math.max(0, Math.round(Number(s.value) || 0));
  s.minOrderValue = Math.max(0, Math.round(Number(s.minOrderValue) || 0));
  s.daysBefore = Math.min(30, Math.max(0, Math.floor(Number(s.daysBefore) || 0)));
  s.daysAfter = Math.min(60, Math.max(0, Math.floor(Number(s.daysAfter) || 0)));
  s.message = String(s.message || DEFAULT_BIRTHDAY_MESSAGE).trim() || DEFAULT_BIRTHDAY_MESSAGE;
  s.enabled = !!s.enabled && s.value > 0;
  return s;
}

/** Calendar date (y, m, d) of `now` in the store's timezone. */
export function localDateParts(now: Date, timeZone: string) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return { y: get('year'), m: get('month'), d: get('day') };
  } catch {
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  }
}

export const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const addDays = (y: number, m: number, d: number, n: number) => {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};

/** Month/day of a stored date-of-birth, or null. */
export function birthdayMonthDay(dob: string | null | undefined): { m: number; d: number } | null {
  if (!dob) return null;
  const s = String(dob);
  const m1 = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m1) return { m: Number(m1[2]), d: Number(m1[3]) };
  const dt = new Date(s);
  if (isNaN(dt.getTime())) return null;
  return { m: dt.getMonth() + 1, d: dt.getDate() };
}

export function describeDiscount(s: Pick<BirthdayOfferSettings, 'type' | 'value'>) {
  return s.type === 'PERCENTAGE' ? `${s.value}%` : `₹${(s.value / 100).toFixed(0)}`;
}

export function renderBirthdayMessage(template: string, vars: { name: string; code: string; discount: string; validUntil: string; store: string }) {
  return template.replace(/\{(name|code|discount|validUntil|store)\}/g, (_, k) => vars[k as keyof typeof vars] || '');
}

export const fmtDate = (isoDate: string) => {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

