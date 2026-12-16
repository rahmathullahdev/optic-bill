import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Search, X, SlidersHorizontal, ArrowDownAZ, ArrowUpAZ } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { PRODUCT_TYPES } from "@/lib/products/product-type";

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

export const ORDER_SORT_OPTIONS: { value: string; label: string }[] = [
  { value: "date", label: "Order date" },
  { value: "invoice", label: "Invoice number" },
  { value: "customer", label: "Customer name" },
  { value: "amount", label: "Amount" },
  { value: "delivery", label: "Delivery date" },
  { value: "updated", label: "Last updated" },
];

/** Number of filters that differ from the defaults, ignoring search and sort. */
export function activeOrderFilterCount(f: OrderFilters): number {
  return (["status", "paymentStatus", "deliveryStatus", "salespersonId", "productType"] as const).filter((k) => f[k] !== "all").length
    + (f.dateFrom || f.dateTo ? 1 : 0);
}

interface OrderToolbarProps {
  filters: OrderFilters;
  onChange: (patch: Partial<OrderFilters>) => void;
  onClearFilters: () => void;
  /** Staff for the salesperson filter. */
  staff?: { id: string; fullName: string }[];
  /** Hide the status selects that make no sense on a fixed view (e.g. Pending Orders). */
  hidePaymentStatus?: boolean;
  hideDeliveryStatus?: boolean;
}

export function OrderToolbar({ filters, onChange, onClearFilters, staff = [], hidePaymentStatus, hideDeliveryStatus }: OrderToolbarProps) {
  const activeFilterCount = activeOrderFilterCount(filters);
  const pick = (key: keyof OrderFilters) => (v: string | null) => { if (v) onChange({ [key]: v } as Partial<OrderFilters>); };

  return (
    <div className="flex flex-col sm:flex-row gap-2 justify-between items-start sm:items-center w-full">
      <div className="relative w-full sm:w-72 lg:w-96">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search invoice no, customer, patient or mobile…"
          className="pl-8 w-full"
          value={filters.search}
          onChange={(e) => onChange({ search: e.target.value })}
          data-testid="orders-search"
        />
        {filters.search && (
          <Button variant="ghost" size="icon" className="absolute right-1 top-1 h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => onChange({ search: "" })}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
        {(filters.dateFrom || filters.dateTo) && (
          <Badge variant="secondary" className="h-8 gap-1 font-normal" data-testid="orders-date-badge">
            {filters.dateField === "invoice" ? "Invoice" : filters.dateField === "delivery" ? "Delivery" : "Order"} date {filters.dateFrom || "…"} → {filters.dateTo || "…"}
            <button type="button" onClick={() => onChange({ dateFrom: "", dateTo: "" })} aria-label="Clear date filter"><X className="h-3 w-3" /></button>
          </Badge>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-10 border-dashed" data-testid="orders-filters">
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              Filters
              {activeFilterCount > 0 && (
                <Badge variant="secondary" className="ml-2 rounded-sm px-1 font-normal">{activeFilterCount}</Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[22rem] max-w-[calc(100vw-2rem)] p-4" align="end">
            <div className="space-y-4">
              <div className="space-y-2">
                <h4 className="font-medium text-sm leading-none">Date</h4>
                <Select value={filters.dateField} onValueChange={pick("dateField")}>
                  <SelectTrigger id="orders-date-field"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="order">Order date</SelectItem>
                    <SelectItem value="invoice">Invoice date</SelectItem>
                    <SelectItem value="delivery">Delivery date</SelectItem>
                  </SelectContent>
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="orders-date-from" className="text-xs text-muted-foreground">From</Label>
                    <Input id="orders-date-from" type="date" value={filters.dateFrom} onChange={(e) => onChange({ dateFrom: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="orders-date-to" className="text-xs text-muted-foreground">To</Label>
                    <Input id="orders-date-to" type="date" value={filters.dateTo} onChange={(e) => onChange({ dateTo: e.target.value })} />
                  </div>
                </div>
              </div>

              {!hidePaymentStatus && (
                <div className="space-y-2">
                  <h4 className="font-medium text-sm leading-none">Payment Status</h4>
                  <Select value={filters.paymentStatus} onValueChange={pick("paymentStatus")}>
                    <SelectTrigger id="orders-payment-status"><SelectValue placeholder="All Payments" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Payments</SelectItem>
                      <SelectItem value="PAID">Paid</SelectItem>
                      <SelectItem value="UNPAID">Unpaid (Pending)</SelectItem>
                      <SelectItem value="PARTIAL">Partial</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {!hideDeliveryStatus && (
                <div className="space-y-2">
                  <h4 className="font-medium text-sm leading-none">Delivery Status</h4>
                  <Select value={filters.deliveryStatus} onValueChange={pick("deliveryStatus")}>
                    <SelectTrigger id="orders-delivery-status"><SelectValue placeholder="All Deliveries" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Deliveries</SelectItem>
                      <SelectItem value="PENDING">Pending</SelectItem>
                      <SelectItem value="READY">Ready for Pickup</SelectItem>
                      <SelectItem value="DELIVERED">Delivered</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <h4 className="font-medium text-sm leading-none">Order Status</h4>
                <Select value={filters.status} onValueChange={pick("status")}>
                  <SelectTrigger id="orders-status"><SelectValue placeholder="All Statuses" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="COMPLETED">Completed</SelectItem>
                    <SelectItem value="DRAFT">Draft</SelectItem>
                    <SelectItem value="CANCELLED">Cancelled</SelectItem>
                    <SelectItem value="REFUNDED">Refunded</SelectItem>
                    <SelectItem value="VOID">Void</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-2">
                  <h4 className="font-medium text-sm leading-none">Salesperson</h4>
                  <Select value={filters.salespersonId} onValueChange={pick("salespersonId")}>
                    <SelectTrigger id="orders-staff"><SelectValue placeholder="All staff" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All staff</SelectItem>
                      {staff.map((u) => <SelectItem key={u.id} value={u.id}>{u.fullName}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <h4 className="font-medium text-sm leading-none">Product Type</h4>
                  <Select value={filters.productType} onValueChange={pick("productType")}>
                    <SelectTrigger id="orders-product-type"><SelectValue placeholder="All products" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All products</SelectItem>
                      {PRODUCT_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="font-medium text-sm leading-none">Sort By</h4>
                <div className="flex gap-2">
                  <Select value={filters.sortBy} onValueChange={pick("sortBy")}>
                    <SelectTrigger id="orders-sort" className="flex-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ORDER_SORT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="outline" size="icon" title={filters.sortDirection === "asc" ? "Ascending" : "Descending"} onClick={() => onChange({ sortDirection: filters.sortDirection === "asc" ? "desc" : "asc" })} data-testid="orders-sort-dir">
                    {filters.sortDirection === "asc" ? <ArrowUpAZ className="h-4 w-4" /> : <ArrowDownAZ className="h-4 w-4" />}
                  </Button>
                </div>
              </div>

              {activeFilterCount > 0 && (
                <Button variant="ghost" className="w-full text-muted-foreground" onClick={onClearFilters}>
                  Clear all filters
                </Button>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
