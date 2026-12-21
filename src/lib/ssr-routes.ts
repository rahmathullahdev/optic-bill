/**
 * Which pages are rendered on the server with their data (SSR) and which load in the browser (CSR).
 *
 * SSR: pages people open directly (start of day, refresh, a new tab, a shared link) where data in the first HTML
 * matters, and record pages, which are rendered per request anyway, so their data costs no extra request.
 * CSR: everything else (forms, the POS screen, reports, settings, tools): static, prefetched for free, and quick
 * on return through useFetch's `instant` cache. Their layouts read no cookie, so they cost the server nothing.
 *
 * A route listed here must have a server page.tsx that loads its data with serverGet(). Until the browser has read
 * the session, ProtectedRoute shows these pages as rendered; every other page waits behind the session check, as
 * it always has, so nothing that reads localStorage or the clock during render is prerendered. For that reason a
 * dynamic route names its static siblings (`not`), which must keep waiting.
 */
interface SsrRoute {
  route: string;
  /** Static pages that share the prefix of a [param] segment, e.g. /customers/new beside /customers/[id]. */
  not?: string[];
}

const SSR_ROUTES: SsrRoute[] = [
  { route: "/" },
  { route: "/customers" },
  { route: "/products" },
  { route: "/orders" },
  { route: "/orders/pending" },
  { route: "/invoices" },
  { route: "/customers/[id]", not: ["new", "import", "print", "loyalty", "marketing", "messages", "offers", "referrals", "dnd"] },
  { route: "/customers/[id]/edit" },
  { route: "/customers/[id]/prescriptions" },
  { route: "/products/[id]", not: ["create", "import", "packages"] },
  { route: "/products/[id]/edit" },
  { route: "/orders/[id]", not: ["create", "pending", "analytics"] },
  { route: "/orders/[id]/edit" },
  { route: "/orders/[id]/order-form" },
  { route: "/invoices/[id]", not: ["new"] },
  { route: "/payments/[id]", not: ["new", "pending"] },
  { route: "/prescriptions/[id]", not: ["new", "appointments", "patients", "print"] },
  { route: "/prescriptions/[id]/edit" },
  { route: "/users/[id]", not: ["new"] },
  { route: "/vendors/[id]", not: ["new", "import"] },
  { route: "/categories/[id]", not: ["new"] },
];

const patterns = SSR_ROUTES.map(({ route, not = [] }) => {
  const param = not.length ? `(?!(?:${not.join("|")})(?:/|$))[^/]+` : "[^/]+";
  return new RegExp(`^${route.replace(/\[[^\]]+\]/g, param)}/?$`);
});

export function isServerRendered(pathname: string): boolean {
  return patterns.some((pattern) => pattern.test(pathname));
}
