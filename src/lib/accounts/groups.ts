/** Ledger types and voucher types. Plain constants, safe to import in the browser. */
export type Nature = 'ASSET' | 'LIABILITY' | 'INCOME' | 'EXPENSE';

export const LEDGER_TYPES = {
  BANK: { label: 'Bank account', nature: 'ASSET' },
  CASH: { label: 'Cash in hand', nature: 'ASSET' },
  CURRENT_ASSET: { label: 'Current asset', nature: 'ASSET' },
  DEPOSIT: { label: 'Deposit (asset)', nature: 'ASSET' },
  FIXED_ASSET: { label: 'Fixed asset', nature: 'ASSET' },
  INVESTMENT: { label: 'Investments', nature: 'ASSET' },
  LOAN_GIVEN: { label: 'Loans and advances (asset)', nature: 'ASSET' },
  STOCK: { label: 'Stock in hand', nature: 'ASSET' },
  DEBTOR: { label: 'Sundry debtors', nature: 'ASSET' },
  BANK_OD: { label: 'Bank overdraft', nature: 'LIABILITY' },
  CAPITAL: { label: 'Capital account', nature: 'LIABILITY' },
  RESERVES: { label: 'Reserves and surplus', nature: 'LIABILITY' },
  CURRENT_LIABILITY: { label: 'Current liabilities', nature: 'LIABILITY' },
  DUTIES: { label: 'Duties and taxes', nature: 'LIABILITY' },
  LOAN_TAKEN: { label: 'Loans (liability)', nature: 'LIABILITY' },
  PROVISION: { label: 'Provisions', nature: 'LIABILITY' },
  CREDITOR: { label: 'Sundry creditors', nature: 'LIABILITY' },
  SALES: { label: 'Sales account', nature: 'INCOME' },
  INDIRECT_INCOME: { label: 'Indirect income', nature: 'INCOME' },
  DIRECT_EXPENSE: { label: 'Direct expense', nature: 'EXPENSE' },
  INDIRECT_EXPENSE: { label: 'Indirect expense', nature: 'EXPENSE' },
} as const satisfies Record<string, { label: string; nature: Nature }>;
export type LedgerType = keyof typeof LEDGER_TYPES;

/** Types kept by the system; people cannot add their own ledger under these. */
const SYSTEM_TYPES: LedgerType[] = ['STOCK', 'DEBTOR', 'CREDITOR', 'SALES'];
export const OWN_LEDGER_TYPES = (Object.keys(LEDGER_TYPES) as LedgerType[]).filter((t) => !SYSTEM_TYPES.includes(t));

/** Ledgers every shop has. Customers, suppliers and expense purposes get one each as well. */
export const SYSTEM_LEDGERS = {
  cash: { name: 'Cash', type: 'CASH' },
  bank: { name: 'Bank', type: 'BANK' },
  stock: { name: 'Stock', type: 'STOCK' },
  'order-goods': { name: 'Goods kept for orders', type: 'CURRENT_ASSET' },
  'input-gst': { name: 'Input GST', type: 'DUTIES' },
  'output-gst': { name: 'Output GST', type: 'DUTIES' },
  'expenses-payable': { name: 'Expenses to be paid', type: 'CURRENT_LIABILITY' },
  'stock-opening': { name: 'Opening stock and stock corrections', type: 'CAPITAL' },
  'opening-balances': { name: 'Opening balances', type: 'CAPITAL' },
  sales: { name: 'Sales', type: 'SALES' },
  'sales-returns': { name: 'Sales returns', type: 'SALES' },
  'goods-cost': { name: 'Cost of goods sold', type: 'DIRECT_EXPENSE' },
  'purchase-charges': { name: 'Purchase charges and discounts', type: 'DIRECT_EXPENSE' },
  'write-offs': { name: 'Stock written off', type: 'DIRECT_EXPENSE' },
} as const satisfies Record<string, { name: string; type: LedgerType }>;
export type SystemLedgerId = keyof typeof SYSTEM_LEDGERS;

/** Vouchers people enter themselves. Sales, purchases, payments and expenses post their own. */
export const MANUAL_VOUCHER_TYPES = { RECEIPT: 'Receipt', PAYMENT: 'Payment', CONTRA: 'Contra', JOURNAL: 'Journal', OPENING: 'Opening balance' } as const;
export type ManualVoucherType = keyof typeof MANUAL_VOUCHER_TYPES;
export const VOUCHER_TYPES = { ...MANUAL_VOUCHER_TYPES, SALES: 'Sales', PURCHASE: 'Purchase', EXPENSE: 'Expense' } as const;
export type VoucherType = keyof typeof VOUCHER_TYPES;

export interface Ledger {
  id: string;
  name: string;
  type: LedgerType;
  /** Added by the shop, so it can be renamed and deleted. */
  own: boolean;
  /** A heading that other ledgers sit under. */
  isGroup?: boolean;
  parentId?: string | null;
  printCode?: string | null;
  notes?: string | null;
  mergedInto?: string | null;
}

export interface VoucherLine { ledgerId: string; debit: number; credit: number }
export interface Voucher {
  id: string;
  number: string;
  type: VoucherType;
  date: string;
  narration: string;
  /** Page of the bill or payment behind it; none for vouchers entered by hand. */
  href: string | null;
  own: boolean;
  branchId?: string;
  branchName?: string;
  lines: VoucherLine[];
}

export const natureOf = (l: Pick<Ledger, 'type'>): Nature => LEDGER_TYPES[l.type].nature;
export const isMoneyLedger = (l: Pick<Ledger, 'type'>) => ['CASH', 'BANK', 'BANK_OD'].includes(l.type);
/** Customer and supplier accounts move through their own payment screens, so a bill's balance always agrees with them. */
export const canEnterByHand = (l: Ledger) => !l.isGroup && !l.mergedInto && !['DEBTOR', 'CREDITOR', 'STOCK'].includes(l.type);
export const canMerge = (l: Ledger) => !l.isGroup && !l.mergedInto && (l.own || l.id.startsWith('expense:'));
/** "₹500.00 Dr": the side a balance (debit less credit) stands on. */
export const drCr = (net: number) => (net === 0 ? '' : net > 0 ? 'Dr' : 'Cr');
