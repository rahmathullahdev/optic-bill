import { fetchClient, ApiResponse } from "@/lib/api-client";

export interface InventoryHistoryQuery {
  page?: number;
  limit?: number;
  search?: string;
  movementType?: string;
  startDate?: string;
  endDate?: string;
  createdBy?: number;
  sort?: "newest" | "oldest";
}

export interface InventoryLedgerRecord {
  id: number;
  productId: number;
  movementType: string;
  quantityChange: number;
  referenceId: number | null;
  notes: string | null;
  createdAt: string;
  createdBy: number;
  product?: {
    id: number;
    name: string;
    sku: string;
  };
  creator?: {
    id: number;
    fullName: string;
  };
}

export interface InventoryHistoryResponse {
  records: InventoryLedgerRecord[];
  pagination: {
    totalRecords: number;
    totalPages: number;
    currentPage: number;
    limit: number;
  };
}

export interface AdjustStockPayload {
  productId: number | string;
  adjustmentType: "IN" | "OUT" | "ADJUSTMENT";
  quantity: number;
  notes?: string;
  referenceId?: number | string;
}

export class InventoryService {
  static async adjustStock(payload: AdjustStockPayload): Promise<{ entry: InventoryLedgerRecord, newStock: number }> {
    const response = await fetchClient<{ success: boolean; data: { entry: InventoryLedgerRecord, newStock: number } }>("/inventory/adjustments", {
      method: "POST",
      data: {
        productId: String(payload.productId),
        newQuantity: payload.quantity,
        reason: payload.notes || payload.adjustmentType,
        adjustmentType: payload.adjustmentType,
      }
    });
    if (!response.success) throw new Error("Failed to adjust stock");
    return response.data;
  }

  static async bulkAdjustStock(payload: { adjustments: AdjustStockPayload[] }): Promise<{ successCount: number, failedCount: number, entries: InventoryLedgerRecord[], updatedStockSummary: Record<number, number> }> {
    const results = await Promise.allSettled(payload.adjustments.map(a => this.adjustStock(a)));
    const entries: InventoryLedgerRecord[] = [];
    const updatedStockSummary: Record<number, number> = {};
    let successCount = 0;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') { successCount++; entries.push(r.value.entry); updatedStockSummary[Number(payload.adjustments[i].productId)] = r.value.newStock; }
    });
    return { successCount, failedCount: results.length - successCount, entries, updatedStockSummary };
  }

  static async getHistory(query: InventoryHistoryQuery = {}): Promise<InventoryHistoryResponse> {
    const response = await fetchClient<{ success: boolean; data: any }>(`/inventory`);
    const movements = response?.data?.movements || [];
    const records = movements.map((m: any, idx: number) => ({
      id: idx + 1, productId: m.productId, movementType: m.movementType, quantityChange: m.quantity || 0,
      referenceId: m.referenceId || null, notes: m.notes || null, createdAt: m.movementDate || m.createdAt,
      createdBy: m.createdBy || 0, product: { id: m.productId, name: m.productName || 'Product', sku: '' },
    }));
    return { records, pagination: { totalRecords: records.length, totalPages: 1, currentPage: 1, limit: records.length || 10 } };
  }
}
