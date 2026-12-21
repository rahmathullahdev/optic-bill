import type { ChallanLine } from '@/lib/purchases/challan';

/** What GET /api/purchases/exceptions returns. */
export interface PurchaseExceptions {
  /** Bills started but not received into stock. */
  drafts: any[];
  /** Goods received on a challan whose tax invoice has not come yet. */
  challans: any[];
  /** The lines of each pending challan, by challan id, with how many are already sold. */
  challanLines: Record<string, ChallanLine[]>;
  /** Bills that carry at least one freight, fitting or rebate adjustment. */
  adjusted: any[];
  /** Every bill, with only what the "Record Purchase Adjustment" picker shows. */
  bills: { id: string; billNumber?: string; purchaseOrderNumber?: string; netAmount?: number; totalAmount?: number }[];
}
