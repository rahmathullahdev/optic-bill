/**
 * One record per physical piece, for products switched to "separate barcode
 * for each piece". The product's own count stays the stock figure; pieces say
 * which one was sold, returned or moved, and when.
 */
export const UNIT_STATUS = {
  AVAILABLE: 'Available', SOLD: 'Sold', IN_TRANSFER: 'In transfer', PURCHASE_RETURN: 'Returned to supplier',
  DAMAGED: 'Damaged', LOST: 'Lost', REMOVED: 'Removed',
} as const;
export type UnitStatus = keyof typeof UNIT_STATUS;

export interface UnitEvent { at: string; status: UnitStatus; note: string; by?: string }
export interface StockUnit {
  id: string; _id: string; barcode: string; productId: string; productName: string; status: UnitStatus;
  branchId?: string; branchName?: string; costPrice?: number; purchaseId?: string; purchaseNumber?: string; invoiceId?: string; invoiceNumber?: string;
  printedAt?: string | null; createdAt: string; history: UnitEvent[]; rev?: string;
}
