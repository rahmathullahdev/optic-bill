"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type RangePreset = "month" | "last-month" | "quarter" | "fy" | "year";

const LABELS: Record<RangePreset, string> = {
  month: "This month",
  "last-month": "Last month",
  quarter: "Last 3 months",
  fy: "This financial year",
  year: "Last 12 months",
};

function iso(d: Date): string {
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

/** Start/end dates (YYYY-MM-DD) for a preset; the Indian FY runs April to March. */
export function presetRange(preset: RangePreset): { startDate: string; endDate: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (preset) {
    case "month":
      return { startDate: iso(new Date(y, m, 1)), endDate: iso(now) };
    case "last-month":
      return { startDate: iso(new Date(y, m - 1, 1)), endDate: iso(new Date(y, m, 0)) };
    case "quarter":
      return { startDate: iso(new Date(y, m - 2, 1)), endDate: iso(now) };
    case "fy": {
      const fyStart = m >= 3 ? new Date(y, 3, 1) : new Date(y - 1, 3, 1);
      return { startDate: iso(fyStart), endDate: iso(now) };
    }
    case "year":
    default:
      return { startDate: iso(new Date(y - 1, m + 1, 1)), endDate: iso(now) };
  }
}

export function RangePicker({ value, onChange, id }: { value: RangePreset; onChange: (v: RangePreset) => void; id?: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange((v as RangePreset) || "month")}>
      <SelectTrigger id={id} className="w-[190px]"><SelectValue /></SelectTrigger>
      <SelectContent>
        {(Object.keys(LABELS) as RangePreset[]).map((k) => <SelectItem key={k} value={k}>{LABELS[k]}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
