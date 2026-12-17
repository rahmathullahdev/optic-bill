"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFetch } from "@/hooks/useApi";
import type { ProductUrlState } from "@/hooks/useProductUrlState";
import { sameCategoryId } from "@/lib/category-id";
import type { ApiAttributeDefinition } from "@/services/product-attribute.service";
import type { ApiMasterItem } from "@/services/master.service";

/** Shown for all products together; choosing a category shows everything recorded for it. */
const COMMON = ["brand", "color", "size", "material", "gender", "shape", "frameType", "quality"];

/** A box that filters a moment after typing stops, with the values in use as suggestions. */
function FilterBox({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  // Cleared or changed from outside, such as by the chips above the list.
  if (shown !== value) { setShown(value); setText(value); }
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => onChange(text.trim()), 400);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={id} list={options.length ? `${id}-list` : undefined} autoComplete="off" placeholder={options.length ? "Type or pick" : "Any"} value={text} onChange={(e) => setText(e.target.value)} />
      {options.length > 0 && <datalist id={`${id}-list`}>{options.map((o) => <option key={o} value={o} />)}</datalist>}
    </div>
  );
}

/** Brand, colour, size, material and the other details kept per category, plus the tray number. */
export function ProductAttributeFilters({ state, updateState }: { state: ProductUrlState; updateState: (updates: Partial<ProductUrlState>) => void }) {
  const { data: defsRes } = useFetch<{ data: ApiAttributeDefinition[] }>("/product-attributes");
  const { data: brandRes } = useFetch<{ data: ApiMasterItem[] }>("/masters/brand");
  const { data: trayRes } = useFetch<{ data: ApiMasterItem[] }>("/masters/trayNo");

  const fields = useMemo(() => {
    const one = state.categoryId !== "all";
    const merged = new Map<string, { label: string; options: Set<string> }>();
    const defs = [...(defsRes?.data || [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    for (const d of defs) {
      if (one ? !sameCategoryId(d.categoryId, state.categoryId) : !COMMON.includes(d.name)) continue;
      const field = merged.get(d.name) || { label: d.label, options: new Set<string>() };
      for (const o of d.options || []) if (o.isActive !== false) field.options.add(String(o.value));
      merged.set(d.name, field);
    }
    if (!merged.has("brand")) merged.set("brand", { label: "Brand", options: new Set() });
    for (const b of brandRes?.data || []) merged.get("brand")!.options.add(b.name);
    const list = [...merged].map(([name, f]) => ({ name, label: f.label, options: [...f.options] }));
    return one ? list : list.sort((a, b) => COMMON.indexOf(a.name) - COMMON.indexOf(b.name));
  }, [defsRes, brandRes, state.categoryId]);

  return (
    <div className="space-y-4" data-testid="attribute-filters">
      <h4 className="font-medium leading-none text-sm border-b pb-2">Brand, colour, size and more</h4>
      {state.categoryId === "all" && <p className="text-xs text-muted-foreground">Choose a category above to see everything recorded for it.</p>}
      <div className="grid grid-cols-2 gap-4">
        {fields.map((f) => <FilterBox key={f.name} id={`filter-${f.name}`} label={f.label} options={f.options} value={String(state[`custom_${f.name}`] || "")} onChange={(v) => updateState({ [`custom_${f.name}`]: v })} />)}
        <FilterBox id="filter-tray" label="Tray No" options={(trayRes?.data || []).map((t) => t.name)} value={state.trayNo} onChange={(v) => updateState({ trayNo: v })} />
      </div>
    </div>
  );
}
