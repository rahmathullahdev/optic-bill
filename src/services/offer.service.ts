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

  getOfferById: async (id: number): Promise<Offer> => {
    const res = await fetchClient<{ success: boolean; data: Offer } | Offer>(`/offers/${id}`);
    return (res as any)?.data ?? res;
  },

  createOffer: async (data: CreateOfferPayload): Promise<Offer> => {
    const res = await fetchClient<{ success: boolean; data: Offer } | Offer>('/offers', {
      method: 'POST',
      data,
    });
    return (res as any)?.data ?? res;
  },

  updateOffer: async (id: number, data: Partial<CreateOfferPayload>): Promise<Offer> => {
    const res = await fetchClient<{ success: boolean; data: Offer } | Offer>(`/offers/${id}`, {
      method: 'PUT',
      data,
    });
    return (res as any)?.data ?? res;
  },

  deleteOffer: async (id: number): Promise<void> => {
    return fetchClient(`/offers/${id}`, {
      method: 'DELETE',
    });
  },

  validateOffer: async (offerId: number, cartTotal: number, items?: any[]): Promise<ValidateOfferResult> => {
    return fetchClient('/offers/validate', {
      method: 'POST',
      data: { offerId, cartTotal, items },
    });
  },
};
