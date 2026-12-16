import { SanityStore } from '@/lib/sanity/db';
import { phoneKey } from '@/lib/customers/duplicates';

/** Numbers asked not to be messaged that do not belong to a customer yet. */
export const loadDndNumbers = () => SanityStore.fetchAll<any>('dndNumber');

/** True when this number was put on the do-not-disturb list before the customer existed. */
export async function isDndNumber(phone: unknown): Promise<boolean> {
  const key = phoneKey(phone);
  return key.length >= 6 && (await loadDndNumbers()).some((n) => phoneKey(n.phone) === key);
}
