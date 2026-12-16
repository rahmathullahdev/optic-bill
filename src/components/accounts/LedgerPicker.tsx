"use client";

import { SearchPicker } from "@/components/shared/SearchPicker";
import { LEDGER_TYPES, type Ledger } from "@/lib/accounts/groups";

/** Search and choose one of the given ledgers. */
export function LedgerPicker({ id, ledgers, value, onChange, placeholder = "Choose a ledger" }: {
  id?: string; ledgers: Ledger[]; value: string; onChange: (id: string) => void; placeholder?: string;
}) {
  return (
    <SearchPicker<Ledger>
      id={id}
      value={value || undefined}
      selectedLabel={ledgers.find((l) => l.id === value)?.name}
      placeholder={placeholder}
      searchPlaceholder="Ledger name, type or print code"
      emptyText="No ledger found."
      load={async (search) => {
        const q = search.trim().toLowerCase();
        return ledgers.filter((l) => !q || [l.name, LEDGER_TYPES[l.type].label, l.printCode].some((t) => t?.toLowerCase().includes(q))).slice(0, 100);
      }}
      getKey={(l) => l.id}
      onSelect={(l) => onChange(l.id)}
      renderItem={(l) => <div className="flex w-full justify-between gap-3"><span>{l.name}</span><span className="text-xs text-muted-foreground">{LEDGER_TYPES[l.type].label}</span></div>}
      contentClassName="sm:w-[380px]"
    />
  );
}
