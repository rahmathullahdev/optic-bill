import { fetchClient } from "@/lib/api-client";
import { ApiCustomer } from "@/types/customer";

export class CustomerService {
  static async getCustomers(search?: string): Promise<ApiCustomer[]> {
    const url = search ? `/customers?search=${encodeURIComponent(search)}` : "/customers";
    const response = await fetchClient<{ success: boolean; data: any[] }>(url);
    const rows = Array.isArray(response.data) ? response.data : ((response as any).data?.data ?? []);
    return rows.map((c: any) => ({ ...c, id: String(c.id ?? c._id ?? "") }));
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
    return response.data;
  }

  static async updateCustomer(id: string | number, data: any): Promise<ApiCustomer> {
    const response = await fetchClient<{ success: boolean; data: ApiCustomer }>(`/customers/${encodeURIComponent(String(id))}`, { method: "PUT", data });
    if (!response.success) throw new Error("Failed to update customer");
    return response.data;
  }
}
