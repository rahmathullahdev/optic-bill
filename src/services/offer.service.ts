import { fetchClient } from '@/lib/api-client';
import { Offer, CreateOfferPayload, ValidateOfferResult } from '../types/offer';

export const OfferService = {
  getOffers: async (params?: { status?: 'ACTIVE' | 'INACTIVE'; search?: string }): Promise<Offer[]> => {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set('status', params.status);
    if (params?.search) searchParams.set('search', params.search);
    
    const res = await fetchClient<{ success: boolean; data: Offer[] } | Offer[]>(`/offers?${searchParams.toString()}`);
    const list = Array.isArray(res) ? res : (res?.data || []);
    if (params?.status === 'ACTIVE') {
      return list.filter((o) => o.isActive !== false);
    }
    if (params?.status === 'INACTIVE') {
      return list.filter((o) => o.isActive === false);
    }
    return list;
  },

  /** Every offer, each coupon with the bills that used it. */
  getRegister: async (): Promise<Offer[]> => (await fetchClient<{ data: Offer[] }>('/offers?withOrders=1')).data || [],

  generateCoupons: async (data: Record<string, unknown>): Promise<{ created: number; codes: string[] }> =>
    (await fetchClient<{ data: { created: number; codes: string[] } }>('/offers/bulk', { method: 'POST', data })).data,

  getOfferById: async (id: string | number): Promise<Offer> => {
    const res = await fetchClient<{ success: boolean; data: Offer } | Offer>(`/offers/${encodeURIComponent(String(id))}`);
    return (res as any)?.data ?? res;
  },

  createOffer: async (data: CreateOfferPayload): Promise<Offer> => {
    const res = await fetchClient<{ success: boolean; data: Offer } | Offer>('/offers', {
      method: 'POST',
      data,
    });
    return (res as any)?.data ?? res;
  },

  updateOffer: async (id: string | number, data: Partial<CreateOfferPayload>): Promise<Offer> => {
    const res = await fetchClient<{ success: boolean; data: Offer } | Offer>(`/offers/${encodeURIComponent(String(id))}`, {
      method: 'PUT',
      data,
    });
    return (res as any)?.data ?? res;
  },

  deleteOffer: async (id: string | number): Promise<void> => {
    return fetchClient(`/offers/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    });
  },

  validateOffer: async (offerId: string | number, cartTotal: number, items?: any[]): Promise<ValidateOfferResult> => {
    const res = await fetchClient<{ success: boolean; data: ValidateOfferResult } | ValidateOfferResult>('/offers/validate', {
      method: 'POST',
      data: { offerId, cartTotal, items },
    });
    return (res as any)?.data ?? res;
  },
};

