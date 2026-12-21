import { useBranch } from "@/contexts/BranchContext";
import { useFetch } from "@/hooks/useApi";
import { stockAt, stockOf } from "@/lib/inventory/places";
import type { ApiLocation } from "@/types/location";
import type { Served } from "@/lib/served";
import { BRANCHES_ENDPOINT, type BranchesResponse } from "@/lib/locations";

export type { BranchesResponse } from "@/lib/locations";

/**
 * The shop's open branches and the one being worked in. `current` is null for
 * a shop with fewer than two branches, where branches do not matter.
 */
export function useBranches(options: { served?: Served<BranchesResponse> | null } = {}) {
  const { activeBranch } = useBranch();
  const { data, isLoading } = useFetch<BranchesResponse>(BRANCHES_ENDPOINT, { served: options.served });
  const branches = data?.data || [];
  const several = branches.length > 1;
  const current = several ? branches.find((b) => String(b.id) === String(activeBranch?.id)) || branches[0] : null;
  const places = branches.map((b) => ({ id: String(b.id), stockKey: b.stockKey ?? null }));
  const stockIn = (product: unknown, branchId?: string | number) => {
    const place = places.find((p) => p.id === String(branchId));
    return several && place ? stockAt(product, { branch: place, all: places }) : stockOf(product);
  };
  return { branches, several, current, isLoading, stockIn, stockHere: (product: unknown) => stockIn(product, current?.id) };
}
