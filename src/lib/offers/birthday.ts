/**
 * Automatic birthday offers.
 *
 * Once a day (Vercel cron, or the first sign-in of the day as a fallback) the
 * store looks for customers whose birthday is today, creates a personal
 * one-time coupon for each, and sends it by WhatsApp / email when those
 * channels are configured. Everything is idempotent per customer per year.
 */
import { SanityStore } from '@/lib/sanity/db';
import { sendEmail, sendWhatsApp, whatsAppConfigured, emailConfigured } from '@/lib/messaging';
import { recordMessage } from '@/lib/messages/send';
import type { Offer } from '@/types/offer';
import {
  normaliseBirthdaySettings, localDateParts, iso, addDays, birthdayMonthDay, describeDiscount, renderBirthdayMessage, fmtDate,
} from './birthday-settings';

export * from './birthday-settings';

const randomCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return `BDAY-${out}`;
};

export interface BirthdayRunResult {
  ran: boolean;
  /** Whether the daily run was due (not throttled): the caller runs the rest of the day's work only then. */
  due: boolean;
  reason?: string;
  date: string;
  created: { customerId: string; name: string; phone: string; code: string; whatsapp: string; email: string }[];
  skipped: number;
}

/**
 * Creates and sends today's birthday coupons. Safe to call repeatedly: a
 * customer gets at most one coupon per calendar year.
 */
export async function runBirthdayOffers(opts: { now?: Date; force?: boolean } = {}): Promise<BirthdayRunResult> {
  const now = opts.now || new Date();
  const settingsDoc: any = (await SanityStore.fetchAll('settings'))[0] || null;
  const settings = normaliseBirthdaySettings(settingsDoc?.birthdayOffer);
  const tz = settingsDoc?.timezone || 'Asia/Kolkata';
  const today = localDateParts(now, tz);
  const todayIso = iso(today.y, today.m, today.d);
  const result: BirthdayRunResult = { ran: false, due: false, date: todayIso, created: [], skipped: 0 };

  // Throttle app-triggered runs (every browser's first visit of the day asks); cron passes force.
  // Checked before the on/off switch so the rest of the daily run is throttled the same way.
  const lastRunAt = settingsDoc?.birthdayOfferLastRunAt ? new Date(settingsDoc.birthdayOfferLastRunAt).getTime() : 0;
  if (!opts.force && now.getTime() - lastRunAt < 6 * 60 * 60 * 1000) { result.reason = 'Already checked recently'; return result; }
  if (settingsDoc?.id) await SanityStore.update('settings', settingsDoc.id, { birthdayOfferLastRunAt: now.toISOString() });
  result.due = true;

  if (!settings.enabled) { result.reason = 'Birthday offer is switched off'; return result; }
  result.ran = true;

  // The birthday we are sending for is `daysBefore` days from today.
  const target = addDays(today.y, today.m, today.d, settings.daysBefore);
  const customers: any[] = await SanityStore.fetchAll('customer', 'defined(dateOfBirth) && dateOfBirth != ""');
  const storeName = settingsDoc?.businessName || 'Our store';

  for (const c of customers) {
    if (c.isDnd || c.isActive === false) continue;
    const md = birthdayMonthDay(c.dateOfBirth);
    if (!md || md.m !== target.m || md.d !== target.d) continue;
    if (Number(c.birthdayOfferYear) === target.y) { result.skipped++; continue; }
    const phone = String(c.phone || '').trim();
    if (!phone) continue;

    const validUntil = addDays(target.y, target.m, target.d, settings.daysAfter);
    const validUntilIso = iso(validUntil.y, validUntil.m, validUntil.d);
    const name = c.fullName || c.name || 'Customer';
    let code = randomCode();
    for (let i = 0; i < 5 && (await SanityStore.findWhere('offer', 'code == $code', { code })); i++) code = randomCode();

    const coupon: Offer = await SanityStore.create('offer', {
      name: `Birthday - ${name}`,
      kind: 'COUPON',
      source: 'BIRTHDAY',
      customerId: c.id,
      code,
      type: settings.type,
      value: settings.value,
      minOrderValue: settings.minOrderValue,
      startDate: todayIso,
      endDate: validUntilIso,
      customerPhone: phone,
      maxUses: 1,
      usedCount: 0,
      applicableProducts: [],
      applicableCategories: [],
      isActive: true,
    });

    const text = renderBirthdayMessage(settings.message, {
      name, code, discount: describeDiscount(settings), validUntil: fmtDate(validUntilIso), store: storeName,
    });
    const wa = settings.sendWhatsApp ? await sendWhatsApp(phone, text) : { status: 'skipped' as const, detail: 'Off in settings' };
    const em = settings.sendEmail && c.email ? await sendEmail(c.email, `Happy Birthday from ${storeName}!`, text) : { status: 'skipped' as const, detail: c.email ? 'Off in settings' : 'No email' };

    await SanityStore.update('offer', coupon.id, {
      message: text,
      delivery: { whatsapp: wa.status, whatsappDetail: wa.detail || null, email: em.status, emailDetail: em.detail || null, sentAt: now.toISOString() },
    });
    await recordMessage('BIRTHDAY_OFFER', coupon.id, { id: c.id, name, phone, email: c.email }, text, wa, em);
    await SanityStore.update('customer', c.id, {
      birthdayOfferYear: target.y,
      birthdayCouponId: coupon.id,
      birthdayCouponCode: code,
      birthdayCouponValidUntil: validUntilIso,
    });
    result.created.push({ customerId: c.id, name, phone, code, whatsapp: wa.status, email: em.status });
  }
  return result;
}

export function birthdayChannels() {
  return { whatsapp: whatsAppConfigured(), email: emailConfigured() };
}
