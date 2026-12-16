import { itemTotals, purchaseTotals, type PurchaseTaxRule } from '@/lib/purchases/totals';

export const TRANSFER_STATUS = { PENDING: 'Pending', RECEIVED: 'Received', CANCELLED: 'Cancelled' } as const;
export type TransferStatus = keyof typeof TRANSFER_STATUS;

export interface TransferLine {
  productId: string; productName: string; sku?: string; barcode?: string; quantity: number;
  /** Pieces moved, for products with a barcode per piece. */
  unitBarcodes?: string[];
  /** Only on a billed transfer: paise per piece, and the GST rate. */
  price?: number; gstPercent?: number; hsnCode?: string;
}
export interface StockTransfer {
  id: string; transferNumber: string; status: TransferStatus; fromBranchId: string; fromBranchName: string; toBranchId: string; toBranchName: string;
  items: TransferLine[]; comment?: string; createdAt: string; createdByName?: string; closedAt?: string; closedByName?: string;
  /** An inter-branch sale: the goods move on a GST bill. */
  billNumber?: string; taxRule?: PurchaseTaxRule; taxableTotal?: number; cgst?: number; sgst?: number; igst?: number; taxTotal?: number; totalAmount?: number; fromGstin?: string; toGstin?: string;
}

/** Same state code on both GSTINs means CGST and SGST, different states IGST. */
export function branchTaxRule(from?: string | null, to?: string | null): PurchaseTaxRule {
  if (!from || !to) return 'NONE';
  return from.slice(0, 2) === to.slice(0, 2) ? 'GST' : 'IGST';
}

const asPurchase = (l: TransferLine) => ({ productId: l.productId, quantity: l.quantity, unitCost: l.price || 0, gstPercent: l.gstPercent || 0 });
export const transferLineTotals = (l: TransferLine, rule: PurchaseTaxRule) => itemTotals(asPurchase(l), rule);
export const transferTotals = (items: TransferLine[], rule: PurchaseTaxRule) => purchaseTotals(items.map(asPurchase), { taxRule: rule });
export const transferQuantity = (t: Pick<StockTransfer, 'items'>) => t.items.reduce((s, i) => s + i.quantity, 0);
