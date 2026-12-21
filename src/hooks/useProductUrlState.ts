import { useSearchParams, usePathname } from "next/navigation";
import { useCallback } from "react";
import { parseProductUrlState, type ProductUrlState } from "@/lib/products/url-state";

export type { ProductUrlState } from "@/lib/products/url-state";

export function useProductUrlState() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const state: ProductUrlState = parseProductUrlState(searchParams);

  const updateState = useCallback((updates: Partial<ProductUrlState>) => {
    const params = new URLSearchParams(searchParams.toString());
    
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined || 
        value === "" || 
        (['categoryId', 'stockStatus', 'status', 'trackInventory', 'negativeInventory'].includes(key) && value === 'all') ||
        (key === 'sort' && value === 'newest') ||
        (key === 'page' && value === 0) ||
        (key === 'size' && value === 10)
      ) {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    });

    // If changing filters or search, reset page to 0 automatically unless page is explicitly in updates
    if (
      Object.keys(updates).some(k => k !== 'page' && k !== 'size' && k !== 'sort') && 
      !("page" in updates)
    ) {
      params.delete("page");
    }

    // In the browser only: the page is rendered on the server, and router.replace would render it there again
    // (and wait for that) on every keystroke. The list loads the new filter itself; useSearchParams follows.
    window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
  }, [searchParams, pathname]);

  const clearFilters = useCallback(() => {
    // Keep only search and sort, clear all other filters
    const updates: Partial<ProductUrlState> = {
      categoryId: "all",
      stockStatus: "all",
      status: "all",
      minPrice: "",
      maxPrice: "",
      minCost: "",
      maxCost: "",
      trayNo: "",
      trackInventory: "all",
      negativeInventory: "all",
      page: 0
    };

    // Clear dynamic custom fields
    searchParams.forEach((_, key) => {
      if (key.startsWith("custom_")) {
        (updates as any)[key] = "";
      }
    });

    updateState(updates);
  }, [searchParams, updateState]);

  return { state, updateState, clearFilters };
}
