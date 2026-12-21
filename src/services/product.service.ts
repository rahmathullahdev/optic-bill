import { fetchClient } from "@/lib/api-client";
import { rememberSavedRow, rememberRemovedRow } from "@/lib/remembered-lists";

export interface ApiProduct {
  id: string;
  categoryId: string;
  sku: string;
  barcode: string;
  name: string;
  description: string;
  costPrice: number;
  mrp?: number;
  sellingPrice: number;
  gstPercent: number;
  minStockAlert: number;
  stock?: number;
  stockQuantity?: number;
  isActive: boolean;
  /** false = service / made-to-order item billed without stock. */
  trackInventory?: boolean;
  /** true = may be billed past zero stock. */
  allowNegativeInventory?: boolean;
  /** PRODUCT_FORM | QUICK_ADD | PURCHASE | IMPORT | API */
  createdFrom?: string;
  productType?: string;
  hsnCode?: string;
  brand?: string;
  /** Tray or rack it is kept in, from Settings → Masters → Tray No. */
  trayNo?: string | null;
  /** Contact lenses: pieces in a box, and the price of a whole box in paise. Stock counts pieces. */
  piecesPerBox?: number | null;
  boxPrice?: number | null;
  /** Lenses counted by power, and whether the addition is part of the power. */
  powerStock?: Record<string, number> | null;
  powerStockAdd?: boolean | null;
  /** Every piece carries its own barcode. */
  unitBarcodes?: boolean;
  barcodeNotRequired?: boolean;
  /** Set by a search that matched the barcode of one piece. */
  matchedUnit?: string;
  attributes: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface GetProductsParams {
  categoryId?: string | number;
  search?: string;
  /** Page size; omit to fetch everything matching. */
  limit?: number;
  page?: number;
}

export const ProductService = {
  getProducts: async (params?: GetProductsParams): Promise<ApiProduct[]> => {
    const query = new URLSearchParams();
    if (params?.categoryId) query.append("categoryId", String(params.categoryId));
    if (params?.search) query.append("search", params.search);
    if (params?.limit) query.append("limit", String(params.limit));
    if (params?.page) query.append("page", String(params.page));
    const queryString = query.toString();
    const endpoint = queryString ? `/products?${queryString}` : "/products";
    const response = await fetchClient<{ success: boolean, data: any[] }>(endpoint);
    const rows = Array.isArray(response.data) ? response.data : ((response as any).data?.data ?? []);
    return rows.map((p: any) => ({
      ...p,
      id: String(p.id ?? p._id ?? ""),
      categoryId: String(p.categoryId ?? ""),
      stock: Number(p.stockQuantity ?? p.stock ?? 0),
      stockQuantity: Number(p.stockQuantity ?? p.stock ?? 0),
      sellingPrice: Number(p.sellingPrice ?? 0),
      costPrice: Number(p.costPrice ?? 0),
    }));
  },

  getProductById: async (id: string | number): Promise<ApiProduct> => {
    const response = await fetchClient<{ success: boolean, data: any }>(`/products/${encodeURIComponent(String(id))}`);
    const p: any = (response as any).data ?? response;
    return { ...p, id: String(p.id ?? p._id ?? id), categoryId: String(p.categoryId ?? ""), stock: Number(p.stockQuantity ?? p.stock ?? 0), stockQuantity: Number(p.stockQuantity ?? p.stock ?? 0) };
  },

  createProduct: async (data: Partial<ApiProduct>): Promise<ApiProduct> => {
    const response = await fetchClient<{ success: boolean, data: ApiProduct }>("/products", { method: "POST", data });
    rememberSavedRow("/products", response.data, true);
    return response.data;
  },

  updateProduct: async (id: string | number, data: Partial<ApiProduct>): Promise<ApiProduct> => {
    const response = await fetchClient<{ success: boolean, data: ApiProduct }>(`/products/${encodeURIComponent(String(id))}`, { method: "PUT", data });
    rememberSavedRow("/products", response.data);
    return response.data;
  },

  deleteProduct: async (id: string | number): Promise<void> => {
    await fetchClient(`/products/${encodeURIComponent(String(id))}`, { method: "DELETE" });
    rememberRemovedRow("/products", id);
  }
};
