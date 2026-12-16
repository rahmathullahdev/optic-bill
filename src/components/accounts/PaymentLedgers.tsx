"use client";

import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFetch } from "@/hooks/useApi";
import { isMoneyLedger, type Ledger } from "@/lib/accounts/groups";
import { fetchClient } from "@/lib/api-client";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, type PaymentMethodCode } from "@/lib/payment-methods";
import type { ShopSettings } from "@/lib/settings/shop";

/** Which cash or bank ledger each payment method lands in. Shown once the shop has a bank ledger of its own. */
export function PaymentLedgers({ ledgers, onChanged }: { ledgers: Ledger[]; onChanged: () => void }) {
  const { data, refetch } = useFetch<{ data: ShopSettings }>("/settings");
  const money = ledgers.filter((l) => isMoneyLedger(l) && !l.isGroup && !l.mergedInto);
  if (!data || !money.some((l) => l.own)) return null;
  const chosen = data.data.methodLedgers || {};
  const idOf = (m: PaymentMethodCode) => chosen[m] || (m === "CASH" ? "cash" : "bank");

  const choose = async (method: PaymentMethodCode, id: string) => {
    try {
      await fetchClient("/settings", { method: "PUT", data: { methodLedgers: { ...chosen, [method]: id } } });
      toast.success(`${PAYMENT_METHOD_LABELS[method]} now goes to ${money.find((l) => l.id === id)?.name}`);
      onChanged();
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not save");
    }
  };

  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-sm font-medium mb-3">Payments go to</div>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {PAYMENT_METHODS.map((m) => (
          <div key={m} className="space-y-1">
            <div className="text-xs text-muted-foreground">{PAYMENT_METHOD_LABELS[m]}</div>
            <Select value={idOf(m)} onValueChange={(v) => v && choose(m, v)}>
              <SelectTrigger id={`method-${m}`} className="w-full"><SelectValue>{ledgers.find((l) => l.id === idOf(m))?.name}</SelectValue></SelectTrigger>
              <SelectContent>{money.filter((l) => (l.type === "CASH") === (m === "CASH")).map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </div>
  );
}
