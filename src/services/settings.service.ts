import { fetchClient } from "@/lib/api-client";
import { CustomField } from "@/types/custom-field";
import type { BirthdayOfferSettings } from "@/lib/offers/birthday-settings";
import type { TaxMode } from "@/lib/billing";
import type { ShopSettings } from "@/lib/settings/shop";

export interface CustomFieldDefinitions {
  products: CustomField[];
  customers: CustomField[];
}

export interface ApiSettings extends ShopSettings {
  id: number;
  businessName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstNumber: string | null;
  /** Default GST handling on New Invoice: added on top, inside the price, or none. */
  taxMode?: TaxMode | null;
  currency: string;
  timezone: string;
  printerSize: string;
  multiBranchEnabled: boolean;
  /** Limits on discounts staff may give at the counter (percent, 0-100; blank = no limit). */
  discountRules?: { maxLinePercent?: number | null; maxCartPercent?: number | null } | null;
  /** Automatic birthday coupon (see src/lib/offers/birthday.ts). */
  birthdayOffer?: Partial<BirthdayOfferSettings> | null;
  birthdayOfferLastRunAt?: string | null;
  customFieldDefinitions: CustomFieldDefinitions;
  createdAt: string;
  updatedAt: string;
}

export const SettingsService = {
  getSettings: async (): Promise<ApiSettings> => {
    const response = await fetchClient<{ success: boolean; data: ApiSettings }>("/settings");
    return response.data;
  },
  
  updateSettings: async (data: Partial<ApiSettings>): Promise<ApiSettings> => {
    const response = await fetchClient<{ success: boolean; data: ApiSettings }>("/settings", {
      method: "PUT",
      data,
    });
    return response.data;
  }
};
