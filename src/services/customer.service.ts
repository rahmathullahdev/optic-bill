import { fetchClient } from "@/lib/api-client";
import { ApiCustomer } from "@/types/customer";
import { rememberSavedRow } from "@/lib/remembered-lists";

export class CustomerService {
  static async getCustomers(search?: string, limit?: number): Promise<ApiCustomer[]> {
    const q = new URLSearchParams();
    if (search) q.set("search", search);
    if (limit) q.set("limit", String(limit));
    const qs = q.toString();
    const url = qs ? `/customers?${qs}` : "/customers";
    const response = await fetchClient<{ success: boolean; data: any[] }>(url);
    const rows = Array.isArray(response.data) ? response.data : ((response as any).data?.data ?? []);
    return rows.map((c: any) => ({ ...c, id: String(c.id ?? c._id ?? "") }));
  }

  /** Up to six customers whose mobile number contains these digits, or whose name contains this text. */
  static async lookupCustomers(by: { phone: string } | { name: string }): Promise<ApiCustomer[]> {
    const q = new URLSearchParams(by as Record<string, string>);
    const response = await fetchClient<{ success: boolean; data: any[] }>(`/customers/lookup?${q}`);
    return (response.data || []).map((c: any) => ({ ...c, id: String(c.id ?? c._id ?? "") }));
  }

  static async getCustomerById(id: string | number, includePrescriptions: boolean = false): Promise<ApiCustomer> {
    const url = `/customers/${encodeURIComponent(String(id))}${includePrescriptions ? '?includePrescriptions=true' : ''}`;
    const response = await fetchClient<{ success: boolean; data: ApiCustomer }>(url);
    if (!response.success) throw new Error("Failed to fetch customer");
    return { ...response.data, id: String(response.data.id) };
  }

  static async createCustomer(data: any): Promise<ApiCustomer> {
    const response = await fetchClient<{ success: boolean; data: ApiCustomer }>("/customers", { method: "POST", data });
    if (!response.success) throw new Error("Failed to create customer");
    rememberSavedRow("/customers?", response.data, true);
    return response.data;
  }

  static async updateCustomer(id: string | number, data: any): Promise<ApiCustomer> {
    const response = await fetchClient<{ success: boolean; data: ApiCustomer }>(`/customers/${encodeURIComponent(String(id))}`, { method: "PUT", data });
    if (!response.success) throw new Error("Failed to update customer");
    rememberSavedRow("/customers?", response.data);
    return response.data;
  }
}
