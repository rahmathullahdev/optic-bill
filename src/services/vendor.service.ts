import { fetchClient } from "@/lib/api-client";

export interface ApiVendor {
  id: string;
  code?: string;
  name: string;
  companyName?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  gstNumber?: string;
  state?: string;
  balance?: number;
  openingBalance?: number;
  totalPaid?: number;
  payable?: number;
  purchasesTotal?: number;
  paidTotal?: number;
  returnsTotal?: number;
  lastPaymentAt?: string | null;
  lastPurchaseAt?: string | null;
  totalPurchases?: number;
  lastPurchaseDate?: string;
  isActive?: boolean;
  createdAt: string;
  updatedAt: string;
}

function normalize(v: any): ApiVendor {
  return { ...v, id: String(v.id ?? v._id ?? ""), name: v.name || v.companyName || "" };
}

export const VendorService = {
  getVendors: async (search?: string): Promise<ApiVendor[]> => {
    const url = search ? `/vendors?search=${encodeURIComponent(search)}` : "/vendors";
    const response = await fetchClient<{ success: boolean; data: any[] }>(url);
    const rows = Array.isArray(response.data) ? response.data : [];
    return rows.map(normalize);
  },

  getVendorById: async (id: string): Promise<ApiVendor> => {
    const response = await fetchClient<{ success: boolean; data: any }>(`/vendors/${encodeURIComponent(id)}`);
    return normalize(response.data);
  },

  createVendor: async (data: Partial<ApiVendor>): Promise<ApiVendor> => {
    const response = await fetchClient<{ success: boolean; data: any }>("/vendors", { method: "POST", data });
    return normalize(response.data);
  },
};
