import { after } from 'next/server';
import { invoiceBalance } from '@/lib/billing';
import { sendEmail, sendWhatsApp, type SendResult } from '@/lib/messaging';
import { paymentMethodLabel } from '@/lib/payment-methods';
import { addDays, iso, fmtDate, localDateParts, normaliseBirthdaySettings } from '@/lib/offers/birthday-settings';
import { parseRange } from '@/lib/reports';
import { cashByMethod } from '@/lib/reports/cash-book';
import { statementSummary } from '@/lib/reports/statement';
import { sanityClient } from '@/lib/sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { formatCurrency } from '@/lib/utils';
import { MESSAGE_EVENTS, messageRule, renderMessage, isDayOfYear, type MessageEvent } from './events';

interface Recipient { id?: string; name?: string | null; phone?: string | null; email?: string | null }
export interface MessageDoc extends Recipient { event: string; text: string; status: string; whatsapp?: string; email?: string | null; detail?: string | null; customerId?: string | null; createdAt: string; sentAt?: string | null; sentByName?: string | null }

const loadSettings = async (): Promise<any> => (await SanityStore.fetchAll<any>('settings'))[0] || {};
const OFF: SendResult = { status: 'skipped' };
const docId = (event: string, ref: string) => `message-${event}-${ref}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120);

/** What happened on both channels, as one status. Nothing sent and nothing failed means: send it by hand. */
function outcome(whatsapp: SendResult, email: SendResult) {
  const results = [whatsapp, email];
  const status = results.some((r) => r.status === 'sent') ? 'SENT' : results.some((r) => r.status === 'failed') ? 'FAILED' : 'TO_SEND';
  const failed = results.filter((r) => r.status === 'failed').map((r) => r.detail).filter(Boolean).join('; ');
  return { status, whatsapp: whatsapp.status, emailStatus: email.status, detail: failed.slice(0, 300) || null, sentAt: status === 'SENT' ? new Date().toISOString() : null };
}

/** Keeps a message that was already sent elsewhere (the birthday coupon) in the list. */
export async function recordMessage(event: string, ref: string, to: Recipient, text: string, whatsapp: SendResult, email: SendResult): Promise<void> {
  const now = new Date().toISOString();
  await sanityClient.createIfNotExists({ _id: docId(event, ref), _type: 'message', event, customerId: to.id || null, name: to.name || null, phone: to.phone || null, email: to.email || null, text, createdAt: now, updatedAt: now, ...outcome(whatsapp, email) });
}

/**
 * Sends one message once. The record is made first under an id of its own, so
 * a retried request or a second run of the day cannot send it again.
 */
async function deliver(settings: any, event: MessageEvent, ref: string, to: Recipient, values: Record<string, string | null | undefined>): Promise<boolean> {
  const rule = messageRule(settings, event);
  const { promo, label } = MESSAGE_EVENTS[event];
  if (!rule.on || (!to.phone && !to.email)) return false;
  const store = settings.businessName || 'Our store';
  const text = renderMessage(rule.text, { store, phone: settings.phone, ...values });
  if (!text) return false;
  const now = new Date().toISOString();
  const _id = docId(event, ref);
  try {
    await sanityClient.create({ _id, _type: 'message', event, promo, customerId: to.id || null, name: to.name || null, phone: to.phone || null, email: to.email || null, text, status: 'SENDING', createdAt: now, updatedAt: now });
  } catch (error: any) {
    if (Number(error?.statusCode) === 409) return false;
    throw error;
  }
  const [whatsapp, email] = await Promise.all([
    settings.messages?.whatsapp !== false && to.phone ? sendWhatsApp(to.phone, text) : OFF,
    settings.messages?.email !== false && to.email ? sendEmail(to.email, `${label} - ${store}`, text) : OFF,
  ]);
  await sanityClient.patch(_id).set({ ...outcome(whatsapp, email), updatedAt: new Date().toISOString() }).commit();
  return true;
}

/** Runs after the answer has gone out, so a slow or failing message never holds up or breaks a sale. */
function later(work: (settings: any) => Promise<unknown>): void {
  after(async () => {
    try { await work(await loadSettings()); } catch (error) { console.error('Message not sent:', error); }
  });
}

const customerOf = async (id: unknown): Promise<any> => (id ? SanityStore.fetchOne<any>('customer', String(id)) : null);
const day = (value: unknown, timeZone: string) => (value ? new Date(String(value)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone }) : '');
const owner = (settings: any): Recipient => ({ name: 'Owner', phone: settings.messages?.ownerPhone || null, email: settings.messages?.ownerEmail || null });

export function messageWelcome(customer: any): void {
  later((settings) => (customer.isDnd ? Promise.resolve() : deliver(settings, 'WELCOME', String(customer.id), { ...customer, name: customer.fullName || customer.name }, { name: customer.fullName || customer.name })));
}

/** A message about one bill: booked, billed, paid, delivered or cancelled. */
export function messageAboutBill(event: 'ORDER_BOOKED' | 'INVOICE' | 'PAYMENT' | 'FEEDBACK' | 'OWNER_VOID', invoiceId: string, extra: { payment?: { amount: number; method: string; at: string }; by?: string; reason?: string } = {}): void {
  later(async (settings) => {
    if (!messageRule(settings, event).on) return;
    const bill = await SanityStore.fetchOne<any>('invoice', invoiceId);
    if (!bill) return;
    const customer = await customerOf(bill.customerId);
    const name = customer?.fullName || customer?.name || bill.customerName || 'Customer';
    const to = MESSAGE_EVENTS[event].to === 'OWNER' ? owner(settings) : { id: customer?.id, name, phone: customer?.phone || bill.customerPhone, email: customer?.email };
    if (MESSAGE_EVENTS[event].promo && customer?.isDnd) return;
    const grandTotal = Number(bill.grandTotal ?? bill.finalAmount) || 0;
    const paidAmount = Number(bill.paidAmount) || 0;
    const balance = invoiceBalance({ grandTotal, paidAmount, returnedAmount: Number(bill.returnedAmount) || 0, refundedAmount: Number(bill.refundedAmount) || 0 });
    const { payment } = extra;
    await deliver(settings, event, `${bill.id}${payment ? `-${payment.at}` : ''}`, to, {
      name, number: bill.invoiceNumber, total: formatCurrency(grandTotal), paid: paidAmount > 0 ? formatCurrency(paidAmount) : '', balance: balance > 0 ? formatCurrency(balance) : '',
      deliveryDate: bill.deliveryStatus === 'DELIVERED' ? '' : day(bill.deliveryDate, settings.timezone || 'Asia/Kolkata'), link: settings.messages?.reviewLink,
      amount: payment && formatCurrency(payment.amount), method: payment && paymentMethodLabel(payment.method), by: extra.by, reason: extra.reason,
    });
  });
}

/** Wishes of the day, and yesterday's figures for the owner. Safe to run many times a day. */
export async function runDailyMessages(now = new Date()): Promise<{ made: number }> {
  const settings = await loadSettings();
  const today = localDateParts(now, settings.timezone || 'Asia/Kolkata');
  let made = 0;

  // The birthday coupon already carries the wish.
  const wishes = ([['BIRTHDAY', 'dateOfBirth'], ['ANNIVERSARY', 'anniversaryDate']] as const)
    .filter(([event]) => messageRule(settings, event).on && !(event === 'BIRTHDAY' && normaliseBirthdaySettings(settings.birthdayOffer).enabled));
  if (wishes.length) {
    for (const c of await SanityStore.fetchAll<any>('customer', 'defined(dateOfBirth) || defined(anniversaryDate)')) {
      if (c.isDnd || c.isActive === false) continue;
      const name = c.fullName || c.name || 'Customer';
      for (const [event, field] of wishes) if (isDayOfYear(c[field], today) && (await deliver(settings, event, `${c.id}-${today.y}`, { id: c.id, name, phone: c.phone, email: c.email }, { name }))) made++;
    }
  }

  if (messageRule(settings, 'OWNER_DAILY').on) {
    const before = addDays(today.y, today.m, today.d, -1);
    const date = iso(before.y, before.m, before.d);
    const s = await statementSummary(parseRange(`http://shop/?date=${date}`));
    const money = (n: number) => (n ? formatCurrency(n) : '');
    const methods = cashByMethod(s.entries.filter((e) => e.kind === 'SALE')).map((m) => `${paymentMethodLabel(m.method)} ${formatCurrency(m.in)}`).join(', ');
    if (await deliver(settings, 'OWNER_DAILY', date, owner(settings), { date: fmtDate(date), bills: String(s.billed.count), total: formatCurrency(s.billed.amount), collected: formatCurrency(s.received), methods: methods || 'none', refunds: money(s.refunded), expenses: money(s.expenses), suppliers: money(s.supplierPayments), other: money(s.vouchers), net: formatCurrency(s.net) })) made++;
  }
  return { made };
}
