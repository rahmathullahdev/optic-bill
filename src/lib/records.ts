import { sanityClient } from '@/lib/sanity/client';

const KINDS: [type: string, label: string][] = [
  ['invoice', 'Invoices and orders'], ['payment', 'Payments'], ['customer', 'Customers'], ['prescription', 'Prescriptions'], ['labJob', 'Lab jobs'],
  ['product', 'Products'], ['inventoryMovement', 'Stock movements'], ['purchase', 'Purchases'], ['vendor', 'Suppliers'], ['expense', 'Expenses'],
];

export interface RecordCount { type: string; label: string; count: number; lastChanged: string | null }

/** How many of each main record the shop has, and when one last changed. */
export async function countRecords(): Promise<RecordCount[]> {
  const parts = KINDS.map(([type]) => `"${type}": { "count": count(*[_type == "${type}"]), "last": *[_type == "${type}"] | order(_updatedAt desc)[0]._updatedAt }`);
  const found: Record<string, { count: number; last: string | null }> = await sanityClient.fetch(`{ ${parts.join(', ')} }`);
  return KINDS.map(([type, label]) => ({ type, label, count: found[type]?.count ?? 0, lastChanged: found[type]?.last ?? null }));
}
