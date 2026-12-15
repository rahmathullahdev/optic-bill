import { fetchClient } from "@/lib/api-client";

export interface ApiCategory {
  id: string;
  name: string;
  description: string;
  parentId?: string | null;
  attributeSchema?: any;
  isActive: boolean;
  /** Built-in category (Frame, Lens, …): cannot be deleted or renamed */
  isSystem?: boolean;
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export const CategoryService = {
  getCategories: async (): Promise<ApiCategory[]> => {
    const response = await fetchClient<{ success: boolean, data: any[] }>("/categories");
    const rows = Array.isArray(response.data) ? response.data : ((response as any).data?.data ?? []);
    return rows.map((c: any) => ({ ...c, id: String(c.id ?? c._id ?? ""), parentId: c.parentId ? String(c.parentId) : null }));
  },
  createCategory: async (data: Partial<ApiCategory>): Promise<ApiCategory> => {
    const response = await fetchClient<{ success: boolean, data: ApiCategory }>("/categories", { method: "POST", data });
    return response.data;
  },
  updateCategory: async (id: string | number, data: Partial<ApiCategory>): Promise<ApiCategory> => {
    const response = await fetchClient<{ success: boolean, data: ApiCategory }>(`/categories/${encodeURIComponent(String(id))}`, { method: "PUT", data });
    return response.data;
  },
  getCategory: async (id: string | number): Promise<ApiCategory> => {
    const response = await fetchClient<{ success: boolean, data: ApiCategory }>(`/categories/${encodeURIComponent(String(id))}`);
    return response.data;
  },
  deleteCategory: async (id: string | number): Promise<void> => {
    await fetchClient(`/categories/${encodeURIComponent(String(id))}`, { method: "DELETE" });
  }
};
