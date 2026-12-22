"use client";

import { NavLink as Link } from "@/components/layout/NavLink";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { useFetch } from "@/hooks/useApi";
import { periodEndpoints } from "@/lib/dashboard/period";
import type { Served } from "@/lib/served";
import type { DashboardCounters } from "@/lib/reports/counters";
import { formatCurrency } from "@/lib/utils";

type Period = DashboardCounters["period"];

const FLOW: { key: keyof Period; label: string; href: string; money?: boolean }[] = [
  { key: "grossSale", label: "Gross sale", href: "/reports/sales", money: true },
  { key: "returns", label: "Sales returns", href: "/sales/returns", money: true },
  { key: "netSale", label: "Net sale", href: "/reports/sales", money: true },
  { key: "collection", label: "Collected from customers", href: "/reports/daily-statement", money: true },
  { key: "refunds", label: "Refunded to customers", href: "/reports/daily-statement", money: true },
  { key: "expenses", label: "Expenses paid", href: "/expenses", money: true },
  { key: "supplierPayments", label: "Paid to suppliers", href: "/vendors", money: true },
  { key: "netCash", label: "Net money in", href: "/reports/daily-statement", money: true },
  { key: "profit", label: "Net profit, without GST", href: "/reports", money: true },
  { key: "eyeTests", label: "Eye testings", href: "/prescriptions" },
  { key: "visitors", label: "Visitors", href: "/reports/visitors" },
  { key: "appointments", label: "Appointments", href: "/prescriptions/appointments" },
];

const show = (value: number | null, money?: boolean) => (money ? formatCurrency(value || 0) : String(value || 0));

/** Today beside the chosen period, and the jobs waiting right now. */
export type CountersResponse = { data: DashboardCounters };

const loading = <p className="py-8 text-center text-sm text-muted-foreground">Loading...</p>;

/** The two cards while their figures are on the way: what the server shows until the counters stream in (page.tsx). */
export function StoreCountersLoading({ periodLabel }: { periodLabel: string }) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" data-testid="store-counters">
      <SectionCard title="Money and footfall" description={`Today compared with ${periodLabel}.`}>{loading}</SectionCard>
      <SectionCard title="Waiting now" description="Work that needs someone, whatever the period.">{loading}</SectionCard>
    </div>
  );
}

export function StoreCounters({ start, end, periodLabel, served }: { start?: string; end?: string; periodLabel: string; served?: Served<CountersResponse> | null }) {
  const { data, error } = useFetch<CountersResponse>(periodEndpoints(start, end).counters, { instant: true, served });
  const c = data?.data;
  if (error) return null;

  const waiting: { label: string; value: string; href: string; note?: string }[] = c ? [
    { label: "Pending orders", value: String(c.waiting.pendingOrders), note: `worth ${formatCurrency(c.waiting.pendingOrderValue)}`, href: "/orders/pending" },
    { label: "Balance to collect", value: formatCurrency(c.waiting.pendingBalance), note: "on pending orders", href: "/orders/pending" },
    { label: "Barcodes to print", value: String(c.waiting.barcodesToPrint), href: "/purchases/barcodes" },
    { label: "Pending purchases", value: String(c.waiting.pendingPurchases), note: "saved as draft", href: "/purchases/exceptions" },
    { label: "Pending challans", value: String(c.waiting.pendingChallans), note: "bill not received", href: "/purchases/exceptions" },
    { label: "Items missing a price", value: String(c.waiting.missingPrice), href: "/purchases/exceptions" },
    { label: "Birthdays today", value: String(c.waiting.birthdays), href: "/customers/marketing" },
    { label: "Anniversaries today", value: String(c.waiting.anniversaries), href: "/customers/marketing" },
  ] : [];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2" data-testid="store-counters">
      <SectionCard title="Money and footfall" description={`Today compared with ${periodLabel}.`}>
        {!c ? loading : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground"><th className="pb-2 text-left font-medium" /><th className="pb-2 text-right font-medium">Today</th><th className="pb-2 text-right font-medium">{periodLabel}</th></tr>
            </thead>
            <tbody>
              {FLOW.filter((f) => c.period[f.key] !== null).map((f) => (
                <tr key={f.key} className="border-t border-border/60">
                  <td className="py-2"><Link href={f.href} className="hover:text-primary hover:underline">{f.label}</Link></td>
                  <td className="py-2 text-right tabular-nums">{show(c.today[f.key], f.money)}</td>
                  <td className="py-2 text-right font-medium tabular-nums">{show(c.period[f.key], f.money)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
      <SectionCard title="Waiting now" description="Work that needs someone, whatever the period.">
        {!c ? loading : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {waiting.map((w) => (
              <Link key={w.label} href={w.href} className="rounded-lg border border-border/70 bg-muted/40 p-3 transition-colors hover:border-primary/40">
                <p className="text-xs text-muted-foreground">{w.label}</p>
                <p className="text-lg font-semibold tabular-nums">{w.value}</p>
                {w.note && <p className="text-xs text-muted-foreground">{w.note}</p>}
              </Link>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
