"use client";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dayKey } from "@/lib/dates";
import { presetRange } from "@/components/reports/RangePicker";

const PRESETS = { today: "Today", week: "This week", month: "This month", "last-month": "Last month", quarter: "Last 3 months", fy: "This financial year", "last-fy": "Last financial year", custom: "Custom dates" } as const;
type Preset = keyof typeof PRESETS;
export interface Dates { preset: Preset; startDate: string; endDate: string }

export function datesFor(preset: Preset, now = new Date()): Dates {
  const today = dayKey(now);
  if (preset === "today") return { preset, startDate: today, endDate: today };
  if (preset === "week") return { preset, startDate: dayKey(new Date(now.getTime() - ((now.getDay() + 6) % 7) * 86400000)), endDate: today };
  if (preset === "last-fy") {
    const year = Number(presetRange("fy").startDate.slice(0, 4));
    return { preset, startDate: `${year - 1}-04-01`, endDate: `${year}-03-31` };
  }
  return { preset, ...presetRange(preset === "custom" ? "month" : preset) };
}

/** Date presets plus custom from and to dates. */
export function DateRangeFields({ value, onChange }: { value: Dates; onChange: (d: Dates) => void }) {
  return (
    <>
      <Select value={value.preset} onValueChange={(v) => v && onChange(v === "custom" ? { ...value, preset: "custom" } : datesFor(v as Preset))}>
        <SelectTrigger id="date-preset" className="w-48"><SelectValue>{PRESETS[value.preset]}</SelectValue></SelectTrigger>
        <SelectContent>{Object.entries(PRESETS).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Input type="date" aria-label="From date" className="w-40" value={value.startDate} onChange={(e) => e.target.value && onChange({ ...value, preset: "custom", startDate: e.target.value })} />
      <span className="text-sm text-muted-foreground">to</span>
      <Input type="date" aria-label="To date" className="w-40" value={value.endDate} onChange={(e) => e.target.value && onChange({ ...value, preset: "custom", endDate: e.target.value })} />
    </>
  );
}
