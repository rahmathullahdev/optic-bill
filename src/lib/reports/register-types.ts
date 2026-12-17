/** Printed line-by-line lists. `dated: false` lists show everything, whatever the date. */
export const REGISTERS = {
  purchases: { label: 'Purchase bills', dated: true },
  'purchase-items': { label: 'Purchase items', dated: true },
  'gst-sales': { label: 'GST output, bill by bill', dated: true },
  'gst-purchases': { label: 'GST input, bill by bill', dated: true },
  transfers: { label: 'Stock transfers', dated: true },
  expenses: { label: 'Expenses', dated: true },
  'eye-tests': { label: 'Eye testing records', dated: true },
  'order-forms': { label: 'Order forms (lab jobs)', dated: true },
  'rx-changes': { label: 'Prescription changes', dated: true },
  'pending-orders': { label: 'Pending orders', dated: false },
  challans: { label: 'Pending challans', dated: false },
  barcodes: { label: 'Barcodes', dated: false },
  products: { label: 'Product codes', dated: false },
  logins: { label: 'Sign-ins', dated: true, adminOnly: true },
} as const;
export type RegisterKey = keyof typeof REGISTERS;

export interface RegisterColumn {
  key: string;
  header: string;
  /** Money is in paise; money and number columns are added up in the footer when `sum` is set. */
  kind?: 'text' | 'date' | 'datetime' | 'money' | 'number';
  sum?: boolean;
}

export interface RegisterData {
  columns: RegisterColumn[];
  rows: (Record<string, any> & { id: string; href?: string })[];
}
