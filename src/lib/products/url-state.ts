/** The products list's filters, kept in the page address. Shared by the server page and the client view. */
export interface ProductUrlState {
  search: string;
  categoryId: string;
  stockStatus: string; // "all", "in-stock", "low-stock", "out-of-stock"
  status: string;      // "all", "active", "inactive"
  minPrice: string;
  maxPrice: string;
  /** Purchase price, shown only to people who may see it. */
  minCost: string;
  maxCost: string;
  trayNo: string;
  /** "all", "yes", "no" */
  trackInventory: string;
  negativeInventory: string;
  sort: string;
  page: number;
  size: number;
  [key: string]: any; // For dynamic custom fields
}

export function parseProductUrlState(params: { get(key: string): string | null; forEach(cb: (value: string, key: string) => void): void }): ProductUrlState {
  // Dynamic custom-field filters
  const customFieldParams: Record<string, string> = {};
  params.forEach((value, key) => {
    if (key.startsWith("custom_")) customFieldParams[key] = value;
  });
  return {
    search: params.get("search") || "",
    categoryId: params.get("categoryId") || "all",
    stockStatus: params.get("stockStatus") || "all",
    status: params.get("status") || "all",
    minPrice: params.get("minPrice") || "",
    maxPrice: params.get("maxPrice") || "",
    minCost: params.get("minCost") || "",
    maxCost: params.get("maxCost") || "",
    trayNo: params.get("trayNo") || "",
    trackInventory: params.get("trackInventory") || "all",
    negativeInventory: params.get("negativeInventory") || "all",
    sort: params.get("sort") || "newest",
    page: parseInt(params.get("page") || "0", 10),
    size: parseInt(params.get("size") || "10", 10),
    ...customFieldParams,
  };
}

/** The /products API request for a filter state: search, filters, sort and paging all run on the server. */
export function productsEndpoint(state: ProductUrlState): string {
  const q = new URLSearchParams();
  if (state.search) q.set("search", state.search);
  if (state.categoryId !== "all") q.set("categoryId", state.categoryId);
  if (state.status !== "all") q.set("isActive", state.status === "active" ? "true" : "false");
  if (state.stockStatus !== "all") q.set("stockStatus", state.stockStatus);
  if (state.minPrice) q.set("minPrice", state.minPrice);
  if (state.maxPrice) q.set("maxPrice", state.maxPrice);
  if (state.minCost) q.set("minCost", state.minCost);
  if (state.maxCost) q.set("maxCost", state.maxCost);
  if (state.trayNo) q.set("trayNo", state.trayNo);
  if (state.trackInventory !== "all") q.set("trackInventory", state.trackInventory);
  if (state.negativeInventory !== "all") q.set("negativeInventory", state.negativeInventory);
  Object.keys(state).forEach((key) => {
    if (key.startsWith("custom_") && state[key] && state[key] !== "all") q.set(key, state[key]);
  });
  const sortMap: Record<string, string> = { newest: "createdAt-desc", oldest: "createdAt-asc" };
  q.set("sort", sortMap[state.sort] || state.sort);
  q.set("page", String(state.page));
  q.set("limit", String(state.size));
  return `/products?${q.toString()}`;
}
