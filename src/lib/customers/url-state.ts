/** The customers list's filters, kept in the page address. Shared by the server page and the client view. */
export interface CustomerUrlState {
  q: string;
  status: string;
  date: string;
  hasFields: string;
  category: string;
  sort: string;
  page: number;
  size: number;
}

export function parseCustomerUrlState(params: { get(key: string): string | null }): CustomerUrlState {
  return {
    q: params.get("q") || "",
    status: params.get("status") || "all",
    date: params.get("date") || "all",
    hasFields: params.get("hasFields") || "all",
    category: params.get("category") || "",
    sort: params.get("sort") || "createdAt-desc",
    page: parseInt(params.get("page") || "0", 10),
    size: parseInt(params.get("size") || "10", 10),
  };
}

/**
 * The /customers API request for a filter state. Search, status, date, sort and paging run on the server. Only the
 * "has custom fields" filter cannot be expressed there, so when it is set the page loads everything and filters
 * locally. A date filter makes the request depend on the moment, so the browser asks again for that one.
 */
export function customersEndpoint(state: CustomerUrlState): string {
  const serverMode = state.hasFields === "all";
  const isActiveParam = state.status === "active" ? "true" : state.status === "inactive" ? "false" : undefined;
  const sinceParam = (() => {
    if (state.date === "all") return undefined;
    const d = new Date();
    if (state.date === "today") d.setDate(d.getDate() - 1);
    else if (state.date === "thisWeek") d.setDate(d.getDate() - 7);
    else if (state.date === "thisMonth") d.setDate(d.getDate() - 30);
    return d.toISOString();
  })();
  const query = [
    state.q ? `search=${encodeURIComponent(state.q)}` : null,
    state.category ? `category=${encodeURIComponent(state.category)}` : null,
    isActiveParam !== undefined ? `isActive=${isActiveParam}` : null,
    serverMode && sinceParam ? `since=${encodeURIComponent(sinceParam)}` : null,
    serverMode ? `sort=${encodeURIComponent(state.sort)}` : null,
    serverMode ? `page=${state.page}` : null,
    serverMode ? `limit=${state.size}` : "limit=5000",
  ].filter(Boolean).join("&");
  return `/customers?${query}`;
}
