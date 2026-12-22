import { warmEndpoint, rememberResponse, rememberedResponse, requestKey } from "@/lib/api-client";

/**
 * What a page loads first, asked for when its link is pointed at (Sidebar), so the page opens with the answer
 * (useFetch `instant` / useInstantLoad). Only pages that load in the browser; the server-rendered ones arrive with
 * their data already. Each endpoint must be exactly what the page asks for with no filters set.
 */
type Endpoint = string | (() => Promise<string>);
const dates = (range: "month" | "fy") => import("@/components/accounts/DateRange").then((m) => m.datesFor(range));

const WARM: Record<string, { endpoints?: Endpoint[]; loads?: { key: string; load: () => Promise<unknown> }[] }> = {
  "/accounts/ledgers": { endpoints: ["/accounts/ledgers"] },
  "/accounts/vouchers": { endpoints: ["/accounts/ledgers", "/settings", async () => { const d = await dates("month"); return `/accounts/vouchers?search=&startDate=${d.startDate}&endDate=${d.endDate}&type=all&page=0&limit=20`; }] },
  "/accounts/statement": { endpoints: ["/accounts/ledgers", async () => { const d = await dates("month"); return `/accounts/statement?ledgerId=cash&startDate=${d.startDate}&endDate=${d.endDate}`; }] },
  "/accounts/balance-sheet": { endpoints: [async () => `/accounts/balance-sheet?endDate=${(await dates("fy")).endDate}`] },
  "/expenses": { endpoints: ["/expenses?search=&type=all&status=all&from=&to=", "/vendors", "/settings"] },
  "/vendors": { endpoints: ["/vendors?withBalance=1"] },
  "/purchases": { endpoints: ["/purchases", "/vendors", "/categories"] },
  "/inventory": { endpoints: ["/inventory/overview", "/categories"] },
  "/categories": { endpoints: ["/categories"] },
  "/customers/messages": { endpoints: ["/messages?page=1&limit=25"] },
  "/customers/offers": { endpoints: ["/offers/loyalty?by=100"], loads: [{ key: "offers-page", load: () => import("@/lib/offers/page-load").then((m) => m.loadOffersPage()) }] },
  "/customers/loyalty": { endpoints: ["/customers/reports/loyalty?limit=100", "/settings"] },
  "/customers/referrals": { endpoints: ["/customers/reports/referrals?limit=100"] },
  "/payments": { loads: [{ key: "payments", load: () => import("@/services/payment.service").then((m) => m.PaymentService.getPayments()) }] },
  "/users": { loads: [{ key: "users", load: () => import("@/services/user.service").then((m) => m.UserService.getAll({ limit: 1000 })) }] },
  "/reports": { loads: [{ key: "reports:sales:month", load: () => import("@/components/reports/tabs/SalesTab").then((m) => m.loadSalesTab()) }] },
};

const warmed = new Map<string, number>();

/** Ask for what the page at `pathname` shows first, unless asked within the last minute. */
export function warmRoute(pathname: string): void {
  const plan = WARM[pathname];
  if (!plan || typeof window === "undefined") return;
  const last = warmed.get(pathname) || 0;
  if (Date.now() - last < 60_000) return;
  warmed.set(pathname, Date.now());
  for (const endpoint of plan.endpoints || []) {
    if (typeof endpoint === "string") warmEndpoint(endpoint);
    else endpoint().then(warmEndpoint).catch(() => {});
  }
  for (const { key, load } of plan.loads || []) {
    const storeKey = requestKey(`instant:${key}`);
    if (rememberedResponse(storeKey)) continue;
    load().then((value) => rememberResponse(storeKey, value)).catch(() => {});
  }
}
