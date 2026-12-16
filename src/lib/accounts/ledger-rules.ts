import type { Ledger, LedgerType } from '@/lib/accounts/groups';

/** Why a ledger cannot be saved like this, or null. */
export function ledgerProblem(input: { name: string; type: LedgerType; isGroup: boolean; parentId: string | null }, ledgers: Map<string, Ledger>, id?: string): string | null {
  const all = [...ledgers.values()].filter((l) => l.id !== id);
  if (all.some((l) => l.name.toLowerCase() === input.name.toLowerCase())) return `There is already a ledger called ${input.name}`;
  if (input.isGroup && input.parentId) return 'A group cannot sit under another group';
  if (input.parentId) {
    const parent = ledgers.get(input.parentId);
    if (!parent?.isGroup) return 'That group no longer exists';
    if (parent.type !== input.type) return `${parent.name} is of another type; choose the same type for this ledger`;
  }
  if (id && all.some((l) => l.parentId === id)) {
    const before = ledgers.get(id);
    if (!input.isGroup || before?.type !== input.type) return 'Move the ledgers out of this group before changing its type';
  }
  return null;
}
