import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import {
  LEDGER_TYPES, MANUAL_VOUCHER_TYPES, OWN_LEDGER_TYPES, SYSTEM_LEDGERS, canEnterByHand, isMoneyLedger,
  type Ledger, type LedgerType, type ManualVoucherType, type Voucher,
} from '@/lib/accounts/groups';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const ledgerSchema = z.object({
  name: z.string().trim().min(2, 'Give the ledger a name').max(80),
  type: z.enum(OWN_LEDGER_TYPES as [LedgerType, ...LedgerType[]]),
  isGroup: z.boolean().default(false),
  parentId: z.string().nullish().transform((v) => v || null),
  printCode: z.string().trim().max(20).nullish().transform((v) => v || null),
  notes: z.string().trim().max(300).nullish().transform((v) => v || null),
});

export const voucherSchema = z.object({
  type: z.enum(Object.keys(MANUAL_VOUCHER_TYPES) as [ManualVoucherType, ...ManualVoucherType[]]),
  date: z.string().regex(DAY, 'Enter the date'),
  narration: z.string().trim().max(300).default(''),
  lines: z.array(z.object({
    ledgerId: z.string().min(1, 'Choose a ledger on every line'),
    debit: z.number().int().min(0).max(100_000_000_000),
    credit: z.number().int().min(0).max(100_000_000_000),
  })).min(2, 'A voucher needs at least two lines').max(40),
});
export type VoucherInput = z.infer<typeof voucherSchema>;

export const expenseLedgerId = (purpose: unknown) => `expense:${String(purpose || 'other').trim().toLowerCase().replace(/\s+/g, '-')}`;

/** The fixed ledgers, one per expense purpose, and those the shop added. Customers and suppliers are added by the books. */
export async function loadLedgers(): Promise<Map<string, Ledger>> {
  const [own, expenses, merges] = await Promise.all([
    SanityStore.fetchAllCached<any>('ledgerAccount', '!defined(deletedAt)'),
    SanityStore.fetchAllCached<any>('expense', '!defined(cancelledAt)'),
    SanityStore.fetchAllCached<any>('ledgerMerge', '!defined(undoneAt)'),
  ]);
  const ledgers = new Map<string, Ledger>();
  for (const [id, l] of Object.entries(SYSTEM_LEDGERS)) ledgers.set(id, { id, name: l.name, type: l.type, own: false });
  for (const e of expenses) {
    const id = expenseLedgerId(e.purpose);
    if (!ledgers.has(id)) ledgers.set(id, { id, name: String(e.purpose || 'Other').trim(), type: 'INDIRECT_EXPENSE', own: false });
  }
  for (const l of own) {
    ledgers.set(String(l.id), {
      id: String(l.id), name: l.name, type: l.type in LEDGER_TYPES ? l.type : 'CURRENT_ASSET', own: true,
      isGroup: l.isGroup === true, parentId: l.parentId || null, printCode: l.printCode || null, notes: l.notes || null,
    });
  }
  for (const m of merges) {
    const from = ledgers.get(m.fromId);
    if (from && ledgers.has(m.toId)) from.mergedInto = m.toId;
  }
  return ledgers;
}

/** The ledger that now holds this one's entries, following merges. */
export function mergedLedger(ledgers: Map<string, Ledger>, id: string): string {
  const seen = new Set<string>();
  let at = id;
  for (let next = ledgers.get(at)?.mergedInto; next && !seen.has(at); next = ledgers.get(at)?.mergedInto) { seen.add(at); at = next; }
  return at;
}

/** Vouchers entered by hand. */
export async function loadOwnVouchers(): Promise<Voucher[]> {
  const rows = await SanityStore.fetchAllCached<any>('voucher', '!defined(cancelledAt)');
  return rows.map((v) => ({
    id: String(v.id), number: v.number, type: v.type, date: v.date, narration: v.narration || '', href: null, own: true,
    branchId: v.branchId, branchName: v.branchName, lines: v.lines || [],
  }));
}

/** Why a voucher cannot be saved, or null. */
export function voucherProblem(v: VoucherInput, ledgers: Map<string, Ledger>): string | null {
  const money: boolean[] = [];
  for (const line of v.lines) {
    const ledger = ledgers.get(line.ledgerId);
    if (!ledger) return 'One of the ledgers no longer exists';
    if (!canEnterByHand(ledger)) return `${ledger.name} cannot be used in a voucher`;
    if ((line.debit > 0) === (line.credit > 0)) return `Enter either a debit or a credit for ${ledger.name}`;
    money.push(isMoneyLedger(ledger));
  }
  const total = (side: 'debit' | 'credit') => v.lines.reduce((s, l) => s + l[side], 0);
  if (total('debit') !== total('credit')) return 'Total debit and total credit must be the same';
  const moneyOn = (side: 'debit' | 'credit') => v.lines.every((l, i) => !l[side] || money[i]);
  if (v.type === 'CONTRA' && !money.every(Boolean)) return 'A contra moves money between cash and bank only';
  if (v.type === 'RECEIPT' && !moneyOn('debit')) return 'A receipt is paid into cash or a bank account';
  if (v.type === 'PAYMENT' && !moneyOn('credit')) return 'A payment is made from cash or a bank account';
  return null;
}

export const voucherDate = (day: string) => new Date(`${day}T12:00:00+05:30`).toISOString();
