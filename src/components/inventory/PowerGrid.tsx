"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { parsePowerKey, powerKey, powerTotal, type PowerQty } from "@/lib/inventory/powers";
import { cn } from "@/lib/utils";

const range = (from: number, to: number, step = 0.25) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => Math.round((from + i * step) * 100) / 100);
const SPH = range(-20, 20);
const CYL = range(-6, 0).reverse();
const ADD = [0, ...range(0.75, 4)];
const show = (v: number) => (v ? `${v > 0 ? "+" : ""}${v.toFixed(2)}` : "0.00");

interface PowerGridProps {
  value: PowerQty;
  /** Leave out for a read-only grid. */
  onChange?: (next: PowerQty) => void;
  /** Bifocal and progressive lenses: one grid per addition. */
  withAdd?: boolean;
}

/**
 * Lens quantities laid out SPH by CYL, the way lens trays are arranged.
 * Powers are in minus-cylinder form. Used to enter purchases and opening
 * stock, and to read the stock of a lens.
 */
export function PowerGrid({ value, onChange, withAdd }: PowerGridProps) {
  const powers = Object.keys(value).map(parsePowerKey);
  const [from, setFrom] = useState(() => Math.min(-4, ...powers.map((p) => p.sph)));
  const [to, setTo] = useState(() => Math.max(2, ...powers.map((p) => p.sph)));
  const [cylTo, setCylTo] = useState(() => Math.min(-2, ...powers.map((p) => p.cyl)));
  const [add, setAdd] = useState(() => powers.find((p) => p.add)?.add || (withAdd && !powers.length ? 1 : 0));
  const rows = SPH.filter((s) => s >= from && s <= to);
  const cols = CYL.filter((c) => c >= cylTo);
  const keyOf = (sph: number, cyl: number) => powerKey({ sph, cyl, add: withAdd ? add : null });

  const set = (key: string, raw: string) => {
    const next = { ...value };
    const n = Math.max(0, Math.min(9999, parseInt(raw, 10) || 0));
    if (n || key in value) next[key] = n;
    if (!n && !raw) delete next[key];
    onChange?.(next);
  };
  const pick = (label: string, current: number, options: number[], change: (v: number) => void, id: string) => (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">{label}
      <Select value={String(current)} onValueChange={(v) => v !== null && change(Number(v))}>
        <SelectTrigger id={id} className="h-8 w-24"><SelectValue>{show(current)}</SelectValue></SelectTrigger>
        <SelectContent>{options.map((o) => <SelectItem key={o} value={String(o)}>{show(o)}</SelectItem>)}</SelectContent>
      </Select>
    </label>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {pick("SPH from", from, SPH.filter((s) => s <= to), setFrom, "grid-sph-from")}
        {pick("to", to, SPH.filter((s) => s >= from), setTo, "grid-sph-to")}
        {pick("CYL to", cylTo, CYL, setCylTo, "grid-cyl-to")}
        {withAdd && pick("Addition", add, ADD, setAdd, "grid-add")}
        <span className="ml-auto text-sm text-muted-foreground">Total <strong className="text-foreground" data-testid="grid-total">{powerTotal(value)}</strong></span>
      </div>
      <div className="max-h-[50vh] overflow-auto rounded-md border">
        <table className="w-full border-collapse text-xs">
          <thead><tr>
            <th className="sticky left-0 top-0 z-20 border-b border-r bg-muted px-3 py-2 text-left">SPH / CYL</th>
            {cols.map((c) => <th key={c} className="sticky top-0 z-10 min-w-14 border-b bg-muted px-2 py-2 text-center">{show(c)}</th>)}
          </tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s}>
              <th className="sticky left-0 z-10 border-r bg-muted px-3 py-1 text-left">{show(s)}</th>
              {cols.map((c) => {
                const key = keyOf(s, c);
                const n = value[key];
                return (
                  <td key={c} className="p-1 text-center">
                    {onChange ? (
                      <Input inputMode="numeric" aria-label={`SPH ${show(s)} CYL ${show(c)}`} className={cn("mx-auto h-7 w-12 px-1 text-center text-xs", n > 0 && "border-primary font-semibold")} value={n ?? ""} onChange={(e) => set(key, e.target.value.replace(/\D/g, ""))} />
                    ) : n === undefined ? <span className="text-muted-foreground/40">·</span> : <span className={cn("inline-block min-w-8 rounded px-1 py-0.5", n > 0 ? "bg-primary/10 font-semibold text-primary" : "bg-destructive/10 text-destructive")}>{n}</span>}
                  </td>
                );
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
