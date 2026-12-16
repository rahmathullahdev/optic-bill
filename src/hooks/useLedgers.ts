import { useFetch } from "@/hooks/useApi";
import type { Ledger } from "@/lib/accounts/groups";

export type LedgerWithBalance = Ledger & { balance: number };

/** Every ledger with today's balance. Inside a branch scope the balances are that branch's. */
export function useLedgers() {
  const { data, isLoading, error, refetch } = useFetch<{ data: LedgerWithBalance[] }>("/accounts/ledgers");
  return { ledgers: data?.data || [], isLoading, error, refetch };
}
