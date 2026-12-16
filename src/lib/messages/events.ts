import { z } from 'zod';
import { birthdayMonthDay } from '@/lib/offers/birthday-settings';

/** Messages the shop can send by itself. No database code here: the settings screen imports it. */
export const MESSAGE_EVENTS = {
  WELCOME: { label: 'Welcome', when: 'A new customer is added', to: 'CUSTOMER', promo: true, fields: ['name', 'store', 'phone'], text: 'Dear {name},\nWelcome to {store}! Thank you for choosing us.\nCall us on {phone} for any help.' },
  ORDER_BOOKED: { label: 'Order booked', when: 'An order is booked before billing', to: 'CUSTOMER', promo: false, fields: ['name', 'number', 'total', 'paid', 'balance', 'deliveryDate', 'store', 'phone'], text: 'Dear {name},\nYour order {number} is booked at {store}.\nTotal: {total}. Advance: {paid}.\nBalance: {balance}.\nExpected delivery: {deliveryDate}.' },
  INVOICE: { label: 'Bill', when: 'A bill is made, or an order is confirmed', to: 'CUSTOMER', promo: false, fields: ['name', 'number', 'total', 'paid', 'balance', 'deliveryDate', 'store', 'phone'], text: 'Dear {name},\nThank you for shopping at {store}. Your bill {number} is {total}.\nPaid: {paid}.\nBalance due: {balance}.\nExpected delivery: {deliveryDate}.' },
  PAYMENT: { label: 'Payment received', when: 'A later payment is taken on a bill', to: 'CUSTOMER', promo: false, fields: ['name', 'number', 'amount', 'method', 'balance', 'store', 'phone'], text: 'Dear {name},\nWe received {amount} by {method} for {number}. Thank you!\nBalance due: {balance}.\n{store}' },
  FEEDBACK: { label: 'Feedback', when: 'An order is delivered', to: 'CUSTOMER', promo: true, fields: ['name', 'number', 'link', 'store', 'phone'], text: 'Dear {name},\nWe hope you like your new glasses from {store}.\nPlease tell us how we did: {link}' },
  BIRTHDAY: { label: 'Birthday wish', when: 'Morning of the birthday', to: 'CUSTOMER', promo: true, fields: ['name', 'store', 'phone'], text: 'Happy Birthday {name}! 🎂\n{store} wishes you a wonderful day.' },
  ANNIVERSARY: { label: 'Anniversary wish', when: 'Morning of the anniversary', to: 'CUSTOMER', promo: true, fields: ['name', 'store', 'phone'], text: 'Happy Anniversary {name}! 🎉\n{store} wishes you many more wonderful years.' },
  OWNER_DAILY: { label: 'Daily collection', when: 'Every morning, for the day before', to: 'OWNER', promo: false, fields: ['date', 'bills', 'total', 'collected', 'methods', 'refunds', 'expenses', 'suppliers', 'other', 'net', 'store'], text: '{store}, {date}\nBills: {bills}, {total}\nCollected: {collected} ({methods})\nRefunds: {refunds}\nExpenses: {expenses}\nPaid to suppliers: {suppliers}\nOther vouchers: {other}\nNet: {net}' },
  OWNER_VOID: { label: 'Bill cancelled', when: 'Someone cancels a bill', to: 'OWNER', promo: false, fields: ['number', 'total', 'name', 'by', 'reason', 'store'], text: 'Bill {number} of {total} for {name} was cancelled by {by}.\nReason: {reason}' },
} as const;
export type MessageEvent = keyof typeof MESSAGE_EVENTS;
export const MESSAGE_EVENT_KEYS = Object.keys(MESSAGE_EVENTS) as MessageEvent[];
/** Name of an event in the message list; the birthday coupon has its own settings page. */
export const messageEventLabel = (event: string): string => (event === 'BIRTHDAY_OFFER' ? 'Birthday coupon' : MESSAGE_EVENTS[event as MessageEvent]?.label || event);

export const MESSAGE_STATUS = { TO_SEND: 'To send', SENT: 'Sent', FAILED: 'Failed', SENDING: 'Sending', DISMISSED: 'Not needed' } as const;
export type MessageStatus = keyof typeof MESSAGE_STATUS;

export const messageSettingsSchema = z.object({
  whatsapp: z.boolean(),
  email: z.boolean(),
  ownerPhone: z.string().trim().max(20).nullable(),
  ownerEmail: z.string().trim().email("The owner's email is not valid").nullable(),
  reviewLink: z.string().trim().max(300).regex(/^https?:\/\/\S+$/, 'The feedback link must start with http:// or https://').nullable(),
  events: z.record(z.string(), z.object({ on: z.boolean().optional(), text: z.string().trim().max(1000).optional() })),
}).partial();
export type MessageSettings = z.infer<typeof messageSettingsSchema>;

/** Is the event on, and what does it say? Every event is off until the shop turns it on. */
export function messageRule(settings: { messages?: MessageSettings | null } | null | undefined, event: MessageEvent): { on: boolean; text: string } {
  const saved = settings?.messages?.events?.[event];
  return { on: saved?.on === true, text: saved?.text?.trim() || MESSAGE_EVENTS[event].text };
}

/** Fills in a message. A line with nothing to fill in, such as the balance of a paid bill, is left out. */
export function renderMessage(text: string, values: Record<string, string | null | undefined>): string {
  return text.split('\n').flatMap((line) => {
    const used = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    if (used.some((key) => !values[key])) return [];
    return [line.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key]))];
  }).join('\n').trim();
}

/** Is the day and month of this date today? Someone born on 29 February is wished on the 28th in other years. */
export function isDayOfYear(date: string | null | undefined, today: { y: number; m: number; d: number }): boolean {
  const md = birthdayMonthDay(date);
  if (!md) return false;
  const leap = new Date(Date.UTC(today.y, 1, 29)).getUTCMonth() === 1;
  const day = md.m === 2 && md.d === 29 && !leap ? 28 : md.d;
  return md.m === today.m && day === today.d;
}
