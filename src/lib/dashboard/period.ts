import { startOfDay, endOfDay, startOfMonth, endOfMonth, subDays } from "date-fns";

/** The dashboard's period picker. Shared by the server page and the client view, so both ask for the same figures. */
export type TimeRangeKey = "all" | "month" | "30d" | "today" | "pick";

/** YYYY-MM of this month, in local time (the server runs on the shop's time zone, see instrumentation.ts). */
export function thisMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function getDateRangeBounds(rangeKey: TimeRangeKey, pickedMonth: string): { start?: string; end?: string } {
  const now = new Date();
  switch (rangeKey) {
    case "today":
      return { start: startOfDay(now).toISOString(), end: endOfDay(now).toISOString() };
    case "30d":
      return { start: startOfDay(subDays(now, 29)).toISOString(), end: endOfDay(now).toISOString() };
    case "month":
      return { start: startOfMonth(now).toISOString(), end: endOfMonth(now).toISOString() };
    case "pick": {
      const [y, m] = pickedMonth.split("-").map(Number);
      const first = new Date(y, m - 1, 1);
      return { start: first.toISOString(), end: endOfMonth(first).toISOString() };
    }
    case "all":
    default:
      // The reports API defaults to the last 30 days when no bounds are given.
      return { start: new Date(2020, 0, 1).toISOString(), end: endOfDay(now).toISOString() };
  }
}

/** The period as the dashboard names it, e.g. "All Time" or "December 2026". */
export function periodLabelOf(rangeKey: TimeRangeKey, pickedMonth: string): string {
  switch (rangeKey) {
    case "today": return "Today";
    case "month": return "This Month";
    case "30d": return "Last 30 Days";
    case "pick": return new Date(`${pickedMonth}-01T12:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    default: return "All Time";
  }
}

/** The report requests for a period, exactly as ReportService builds them. */
export function periodEndpoints(start?: string, end?: string) {
  const q = new URLSearchParams();
  if (start) q.append("startDate", start);
  if (end) q.append("endDate", end);
  const base = q.toString();
  return {
    sales: base ? `/reports/sales?${base}` : "/reports/sales",
    trend: `/reports/revenue?${base ? `${base}&` : ""}groupBy=daily`,
    customers: base ? `/reports/customers?${base}` : "/reports/customers",
    counters: `/reports/counters?startDate=${encodeURIComponent(start || "")}&endDate=${encodeURIComponent(end || "")}`,
  };
}
