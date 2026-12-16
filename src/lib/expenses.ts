import { z } from 'zod';
import { PAYMENT_METHODS } from '@/lib/payment-methods';

/** Petty: cash spent without a supplier bill. Bill: an invoice from a supplier, with GST. */
export const EXPENSE_TYPES = { PETTY: 'Petty expense', BILL: 'Bill expense' } as const;
export type ExpenseType = keyof typeof EXPENSE_TYPES;

export const expenseSchema = z.object({
  type: z.enum(['PETTY', 'BILL']),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Enter the expense date'),
  purpose: z.string().trim().min(2, 'Say what the money was spent on').max(200),
  /** Amount before GST, in paise. */
  amount: z.number().int().positive('Enter the amount').max(1_000_000_000),
  gstPercent: z.number().min(0).max(100).default(0),
  vendorId: z.string().trim().nullish(),
  vendorName: z.string().trim().max(200).nullish(),
  billNumber: z.string().trim().max(80).nullish(),
  status: z.enum(['PAID', 'PENDING']).default('PAID'),
  method: z.enum(PAYMENT_METHODS).default('CASH'),
  paidDate: z.string().nullish(),
  referenceNumber: z.string().trim().max(80).nullish(),
  remark: z.string().trim().max(500).nullish(),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

export interface Expense extends ExpenseInput {
  id: string;
  voucherNumber: string;
  taxAmount: number;
  /** Amount including GST, in paise. */
  totalAmount: number;
  /** When the money left the shop; null while the bill is pending. */
  paidAt: string | null;
  cancelledAt?: string | null;
  createdByName?: string;
  createdAt: string;
}

const iso = (v: string) => (v.length === 10 ? new Date(`${v}T12:00:00+05:30`) : new Date(v)).toISOString();

/** The stored fields of an expense, with its tax and total worked out. */
export function expenseFields(input: ExpenseInput) {
  const gstPercent = input.type === 'BILL' ? input.gstPercent : 0;
  const taxAmount = Math.round((input.amount * gstPercent) / 100);
  const expenseDate = iso(input.expenseDate);
  return {
    ...input, gstPercent, expenseDate, taxAmount, totalAmount: input.amount + taxAmount,
    paidAt: input.status === 'PAID' ? (input.paidDate ? iso(input.paidDate) : expenseDate) : null,
    vendorId: input.vendorId || null, vendorName: input.vendorName || null, billNumber: input.billNumber || null,
    referenceNumber: input.referenceNumber || null, remark: input.remark || null,
  };
}
