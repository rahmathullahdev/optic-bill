/** Ways money moves in or out of the shop. Plain constants, safe to import in the browser. */
export const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD'] as const;
export type PaymentMethodCode = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethodCode, string> = { CASH: 'Cash', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', CHEQUE: 'Cheque', CARD: 'Card' };
export const paymentMethodLabel = (code: string | null | undefined): string => PAYMENT_METHOD_LABELS[code as PaymentMethodCode] || String(code || '');
