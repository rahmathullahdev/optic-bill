import { useFetch } from "@/hooks/useApi";
import type { Ledger } from "@/lib/accounts/groups";

export type LedgerWithBalance = Ledger & { balance: number };

/** Every ledger with today's balance. Inside a branch scope the balances are that branch's. */
export function useLedgers() {
  // Shown as last seen at once; the balances of today replace them when they arrive (lib/browser-store).
  const { data, isLoading, error, refetch } = useFetch<{ data: LedgerWithBalance[] }>("/accounts/ledgers", { instant: true });
  return { ledgers: data?.data || [], isLoading, error, refetch };
}
