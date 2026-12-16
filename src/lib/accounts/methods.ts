import { SanityStore } from '@/lib/sanity/db';
import { PAYMENT_METHODS } from '@/lib/payment-methods';

/** The ledger each payment method lands in: the shop's choice, else Cash for cash and Bank for the rest. */
export async function methodLedgerIds(): Promise<Record<string, string>> {
  const settings = (await SanityStore.fetchAll<any>('settings'))[0];
  return Object.fromEntries(PAYMENT_METHODS.map((m) => [m, settings?.methodLedgers?.[m] || (m === 'CASH' ? 'cash' : 'bank')]));
}
