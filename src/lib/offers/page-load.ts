import { OfferService } from "@/services/offer.service";
import { CategoryService, type ApiCategory } from "@/services/category.service";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import { requestKey } from "@/lib/api-client";
import type { Offer } from "@/types/offer";

/** What the Offers & Coupons page shows first, loaded in one burst and kept for the next visit (lib/warm-routes). */
export type OffersPageData = { offers: Offer[]; categories: ApiCategory[]; settings: ApiSettings | null };

export const OFFERS_PAGE_KEY = "offers-page";
export const OFFERS_PAGE_STORE_KEY = requestKey(`instant:${OFFERS_PAGE_KEY}`);

export async function loadOffersPage(): Promise<OffersPageData> {
  const [offers, categories, settings] = await Promise.all([
    OfferService.getRegister(),
    CategoryService.getCategories(),
    SettingsService.getSettings().catch(() => null),
  ]);
  return { offers, categories: categories || [], settings };
}
