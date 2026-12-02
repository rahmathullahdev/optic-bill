import { fetchClient, buildQueryString } from '../lib/api-client';
import { ApiLocation, CreateLocationDto, UpdateLocationDto } from '../types/location';

interface LocationListResponse { success: boolean; data: ApiLocation[]; }
interface LocationResponse { success: boolean; data: ApiLocation; }

export const locationService = {
  getLocations: async (params?: { search?: string; isActive?: boolean; page?: number; limit?: number }) => {
    const query = buildQueryString(params);
    const res = await fetchClient<any>(`/locations${query}`);
    const rows = Array.isArray(res?.data) ? res.data : (res?.data?.data || []);
    return { ...res, data: rows.map((l:any)=>({ ...l, id: String(l.id ?? l._id ?? '') })) } as LocationListResponse;
  },
  getLocation: async (id: string | number) => fetchClient<LocationResponse>(`/locations/${encodeURIComponent(String(id))}`),
  createLocation: async (data: CreateLocationDto) => fetchClient<LocationResponse>('/locations', { method: 'POST', data }),
  updateLocation: async (id: string | number, data: UpdateLocationDto) => fetchClient<LocationResponse>(`/locations/${encodeURIComponent(String(id))}`, { method: 'PUT', data }),
  deleteLocation: async (id: string | number) => fetchClient<{ success: boolean; message: string }>(`/locations/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
};
