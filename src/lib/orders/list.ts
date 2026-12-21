import type { ApiInvoice } from "@/types/order";

/** Everything the sales history can be narrowed and ordered by (mirrors the reference ERP's search bar). */
export interface OrderFilters {
  search: string;
  status: string;
  paymentStatus: string;
  deliveryStatus: string;
  dateField: "order" | "invoice" | "delivery";
  dateFrom: string;
  dateTo: string;
  salespersonId: string;
  productType: string;
  sortBy: string;
  sortDirection: "asc" | "desc";
}

export const DEFAULT_ORDER_FILTERS: OrderFilters = {
  search: "",
  status: "all",
  paymentStatus: "all",
  deliveryStatus: "all",
  dateField: "order",
  dateFrom: "",
  dateTo: "",
  salespersonId: "all",
  productType: "all",
  sortBy: "date",
  sortDirection: "desc",
};

export type OrdersView = "all" | "pending" | "invoices";

/** The /invoices request for one page of a sales-history view. Shared by the server page and the browser. */
export function ordersListEndpoint(view: OrdersView, page: number, limit: number, filters: OrderFilters): string {
  const isSettled = view === "invoices";
  return invoicesEndpoint({
    page,
    limit,
    search: filters.search,
    status: filters.status,
    paymentStatus: isSettled ? undefined : filters.paymentStatus,
    deliveryStatus: filters.deliveryStatus,
    dateField: filters.dateField,
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    salespersonId: filters.salespersonId,
    productType: filters.productType,
    sortBy: filters.sortBy,
    sortDirection: filters.sortDirection,
    pending: view === "pending" || undefined,
    settled: isSettled || undefined,
  });
}

/** /invoices with the given filters; empty values and "all" are left out. */
export function invoicesEndpoint(params?: object): string {
  const query = new URLSearchParams();
  if (params) Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== "" && value !== "all") query.append(key, String(value)); });
  const queryString = query.toString();
  return queryString ? `/invoices?${queryString}` : "/invoices";
}

/** The /invoices response as one page of bills and the total. */
export function readOrdersPage(response: { data?: unknown; meta?: { totalRecords?: number } }): { data: ApiInvoice[]; total: number } {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = Array.isArray(response.data) ? response.data : ((response as any).data?.data ?? []);
  return { data: rows.map((i) => ({ ...i, id: String(i.id ?? i._id ?? "") })), total: response.meta?.totalRecords || rows.length || 0 };
}
