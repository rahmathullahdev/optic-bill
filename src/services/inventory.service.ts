import { fetchClient } from "@/lib/api-client";
import { dayKey } from "@/lib/dates";

export interface InventoryHistoryQuery { page?: number; limit?: number; search?: string; movementType?: string; startDate?: string; endDate?: string; createdBy?: number; sort?: "newest" | "oldest"; productType?: string; branchId?: string; /** Records with no branch belong to this one. */ mainBranchId?: string; }
export interface InventoryLedgerRecord { id: string; productId: string; movementType: string; quantityChange: number; referenceId: string | null; referenceType?: string | null; notes: string | null; createdAt: string; createdBy: string; product?: { id: string; name: string; sku: string }; creator?: { id: string; fullName: string }; }
export interface InventoryHistoryResponse { records: InventoryLedgerRecord[]; /** Kinds of movement on record. */ types: string[]; pagination: { totalRecords: number; totalPages: number; currentPage: number; limit: number; }; }
export interface AdjustStockPayload { productId: string | number; adjustmentType: "IN" | "OUT" | "ADJUSTMENT"; quantity?: number; newQuantity?: number; notes?: string; referenceId?: string | number; }

export class InventoryService {
  static async adjustStock(payload: AdjustStockPayload): Promise<{ entry: InventoryLedgerRecord, newStock: number }> {
    const response = await fetchClient<{ success: boolean; data: { entry: InventoryLedgerRecord, newStock: number } }>("/inventory/adjustments", {
      method: "POST",
      data: {
        productId: String(payload.productId),
        quantity: payload.quantity,
        newQuantity: payload.newQuantity,
        adjustmentType: payload.adjustmentType,
        reason: payload.notes || payload.adjustmentType,
        referenceId: payload.referenceId,
      },
    });
    if (!response.success) throw new Error("Failed to adjust stock");
    return response.data;
  }

  static async bulkAdjustStock(payload: { adjustments: AdjustStockPayload[] }): Promise<{ successCount: number, failedCount: number, entries: InventoryLedgerRecord[], updatedStockSummary: Record<string, number> }> {
    const results = await Promise.allSettled(payload.adjustments.map(a => this.adjustStock(a)));
    const entries: InventoryLedgerRecord[] = [];
    const updatedStockSummary: Record<string, number> = {};
    let successCount = 0;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') { successCount++; entries.push(r.value.entry); updatedStockSummary[String(payload.adjustments[i].productId)] = r.value.newStock; }
    });
    return { successCount, failedCount: results.length - successCount, entries, updatedStockSummary };
  }

  static async getHistory(query: InventoryHistoryQuery = {}): Promise<InventoryHistoryResponse> {
    const response = await fetchClient<{ success: boolean; data: any }>(`/inventory`);
    const movements = Array.isArray(response?.data) ? response.data : (response?.data?.movements || []);
    const products = new Map<string, any>((response?.data?.products || []).map((p: any) => [String(p.id), p]));
    let records = movements.map((m: any, idx: number) => ({
      id: String(m.id ?? m._id ?? idx), productId: String(m.productId ?? ''), movementType: m.movementType || m.type || 'ADJUSTMENT',
      quantityChange: Number(m.quantityChange ?? m.quantity ?? 0), referenceId: m.referenceId ?? null, referenceType: m.referenceType ?? null, notes: m.notes ?? null,
      createdAt: m.movementDate || m.createdAt || new Date(0).toISOString(), createdBy: String(m.createdBy ?? ''),
      product: { id: String(m.productId ?? ''), name: m.productName || m.product?.name || 'Product', sku: m.product?.sku || products.get(String(m.productId))?.sku || '' },
      productType: String(products.get(String(m.productId))?.productType || 'OTHER'), branchId: m.branchId ? String(m.branchId) : null,
    }));
    if (query.search) { const q = query.search.toLowerCase(); records = records.filter((r:any) => r.product.name.toLowerCase().includes(q) || r.product.sku.toLowerCase().includes(q) || String(r.notes || '').toLowerCase().includes(q) || String(r.referenceId || '').toLowerCase().includes(q)); }
    const types = [...new Set<string>(movements.map((m: any) => m.movementType || m.type || 'ADJUSTMENT'))].sort();
    if (query.productType && query.productType !== 'all') records = records.filter((r:any) => r.productType === query.productType);
    if (query.branchId && query.branchId !== 'all') records = records.filter((r:any) => (r.branchId || query.mainBranchId) === query.branchId);
    if (query.startDate) records = records.filter((r:any) => dayKey(new Date(r.createdAt)) >= query.startDate!);
    if (query.endDate) records = records.filter((r:any) => dayKey(new Date(r.createdAt)) <= query.endDate!);
    if (query.movementType && query.movementType !== 'all') records = records.filter((r:any) => r.movementType === query.movementType);
    records.sort((a:any,b:any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const limit = query.limit || 10; const page = query.page || 1; const start = (page - 1) * limit;
    return { records: records.slice(start, start + limit), types, pagination: { totalRecords: records.length, totalPages: Math.max(1, Math.ceil(records.length/limit)), currentPage: page, limit } };
  }
}
