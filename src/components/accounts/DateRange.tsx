"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dayKey } from "@/lib/dates";
import { presetRange } from "@/components/reports/RangePicker";

const PRESETS = { all: "All dates", today: "Today", week: "This week", month: "This month", "last-month": "Last month", quarter: "Last 3 months", fy: "This financial year", "last-fy": "Last financial year", custom: "Custom dates" } as const;
type Preset = keyof typeof PRESETS;
export interface Dates { preset: Preset; startDate: string; endDate: string }

export function datesFor(preset: Preset, now = new Date()): Dates {
  const today = dayKey(now);
  if (preset === "all") return { preset, startDate: "", endDate: "" };
  if (preset === "today") return { preset, startDate: today, endDate: today };
  if (preset === "week") return { preset, startDate: dayKey(new Date(now.getTime() - ((now.getDay() + 6) % 7) * 86400000)), endDate: today };
  if (preset === "last-fy") {
    const year = Number(presetRange("fy").startDate.slice(0, 4));
    return { preset, startDate: `${year - 1}-04-01`, endDate: `${year}-03-31` };
  }
  return { preset, ...presetRange(preset === "custom" ? "month" : preset) };
}

/** Is this moment inside the chosen dates? An empty date does not limit. */
export function inDates(value: string | null | undefined, { startDate, endDate }: Dates): boolean {
  if (!startDate && !endDate) return true;
  if (!value) return false;
  const day = dayKey(new Date(value));
  return (!startDate || day >= startDate) && (!endDate || day <= endDate);
}

/** Date presets plus custom from and to dates. `allowAll` offers "All dates" and lets a date be left empty. */
export function DateRangeFields({ value, onChange, allowAll }: { value: Dates; onChange: (d: Dates) => void; allowAll?: boolean }) {
  return (
    <>
      <Select value={value.preset} onValueChange={(v) => v && onChange(v === "custom" ? { ...value, preset: "custom" } : datesFor(v as Preset))}>
        <SelectTrigger id="date-preset" className="w-48"><SelectValue>{PRESETS[value.preset]}</SelectValue></SelectTrigger>
        <SelectContent>{Object.entries(PRESETS).filter(([v]) => allowAll || v !== "all").map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Input type="date" aria-label="From date" className="w-40" value={value.startDate} max={value.endDate || undefined} onChange={(e) => (allowAll || e.target.value) && onChange({ ...value, preset: "custom", startDate: e.target.value })} />
      <span className="text-sm text-muted-foreground">to</span>
      <Input type="date" aria-label="To date" className="w-40" value={value.endDate} min={value.startDate || undefined} onChange={(e) => (allowAll || e.target.value) && onChange({ ...value, preset: "custom", endDate: e.target.value })} />
    </>
  );
}
