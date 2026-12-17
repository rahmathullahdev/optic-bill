import { useCallback, useMemo } from "react";
import { useFetch } from "@/hooks/useApi";
import { defaultGstForCategory, defaultHsnForCategory } from "@/lib/products/product-type";
import type { ApiMasterItem } from "@/services/master.service";
import type { ApiSettings } from "@/services/settings.service";

export interface GstRate { value: number; label: string }

/** GST rates from Settings → Masters → Tax, and the rate and HSN code a new product in a category starts with. */
export function useGstRates(enabled = true) {
  const { data: tax, isLoading: loadingTax } = useFetch<{ data: ApiMasterItem[] }>("/masters/tax", { enabled });
  const { data: settings, isLoading: loadingSettings } = useFetch<{ data: ApiSettings }>("/settings", { enabled });
  const own = settings?.data?.productGst;
  const ownHsn = settings?.data?.productHsn;

  const rates = useMemo(() => {
    const byValue = new Map<number, GstRate>();
    for (const item of tax?.data || []) {
      if (item.value === undefined || item.value === null) continue;
      const value = Number(item.value);
      if (Number.isFinite(value) && !byValue.has(value)) byValue.set(value, { value, label: item.name.includes("%") ? item.name : `${item.name} (${value}%)` });
    }
    return [...byValue.values()].sort((a, b) => a.value - b.value);
  }, [tax]);

  /** The list, always with the rate already on the product, even if the shop has switched it off. */
  const ratesWith = useCallback(
    (current: number) => (rates.some((r) => r.value === current) ? rates : [...rates, { value: current, label: `GST ${current}%` }].sort((a, b) => a.value - b.value)),
    [rates]
  );
  const rateFor = useCallback((categoryName: string | null | undefined) => defaultGstForCategory(categoryName, own), [own]);
  const hsnFor = useCallback((categoryName: string | null | undefined) => defaultHsnForCategory(categoryName, ownHsn), [ownHsn]);

  return { rates, ratesWith, rateFor, hsnFor, ready: !loadingTax && !loadingSettings };
}
