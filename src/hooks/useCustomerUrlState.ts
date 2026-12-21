import { useSearchParams, usePathname } from "next/navigation";
import { useCallback } from "react";
import { parseCustomerUrlState, type CustomerUrlState } from "@/lib/customers/url-state";

export type { CustomerUrlState } from "@/lib/customers/url-state";

export function useCustomerUrlState() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const state: CustomerUrlState = parseCustomerUrlState(searchParams);

  const updateState = useCallback((updates: Partial<CustomerUrlState>) => {
    const params = new URLSearchParams(searchParams.toString());
    
    Object.entries(updates).forEach(([key, value]) => {
      if (
        value === undefined || 
        value === "" || 
        (key === 'status' && value === 'all') ||
        (key === 'date' && value === 'all') ||
        (key === 'hasFields' && value === 'all') ||
        (key === 'sort' && value === 'createdAt-desc') ||
        (key === 'page' && value === 0) ||
        (key === 'size' && value === 10)
      ) {
        params.delete(key);
      } else {
        params.set(key, String(value));
      }
    });

    // If changing filters or search, reset page to 0 automatically unless page is explicitly in updates
    if (("q" in updates || "status" in updates || "date" in updates || "hasFields" in updates || "category" in updates) && !("page" in updates)) {
      params.delete("page");
    }

    // In the browser only: the page is rendered on the server, and router.replace would render it there again
    // (and wait for that) on every keystroke. The list loads the new filter itself; useSearchParams follows.
    window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
  }, [searchParams, pathname]);

  const clearFilters = useCallback(() => {
    updateState({
      q: "",
      status: "all",
      date: "all",
      hasFields: "all",
      category: "",
      page: 0
    });
  }, [updateState]);

  return { state, updateState, clearFilters };
}
