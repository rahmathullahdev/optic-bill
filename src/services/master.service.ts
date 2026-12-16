import { fetchClient } from "@/lib/api-client";

export interface ApiMasterItem {
  id: string;
  masterType: string;
  name: string;
  value?: number;
  displayOrder?: number;
  isActive?: boolean;
  isSystem?: boolean;
  createdAt?: string;
  updatedAt?: string;
  createdByName?: string;
  updatedByName?: string;
}

export const MasterService = {
  list: async (type: string, includeInactive = false): Promise<ApiMasterItem[]> => {
    const res = await fetchClient<{ success: boolean; data: ApiMasterItem[] }>(`/masters/${type}${includeInactive ? "?includeInactive=true" : ""}`);
    return (res.data || []).map((i) => ({ ...i, id: String(i.id) }));
  },
  create: async (type: string, data: { name: string; value?: number | string }): Promise<ApiMasterItem> => {
    const res = await fetchClient<{ success: boolean; data: ApiMasterItem }>(`/masters/${type}`, { method: "POST", data });
    return { ...res.data, id: String(res.data.id) };
  },
  update: async (type: string, id: string, data: Partial<ApiMasterItem>): Promise<ApiMasterItem> => {
    const res = await fetchClient<{ success: boolean; data: ApiMasterItem }>(`/masters/${type}/${encodeURIComponent(id)}`, { method: "PUT", data });
    return res.data;
  },
  remove: async (type: string, id: string): Promise<void> => {
    await fetchClient(`/masters/${type}/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};
