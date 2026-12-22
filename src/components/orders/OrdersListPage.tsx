"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { OrderTable } from "@/components/orders/OrderTable";
import { OrderSkeleton } from "@/components/orders/OrderSkeleton";
import { OrderToolbar, DEFAULT_ORDER_FILTERS, type OrderFilters } from "@/components/orders/OrderToolbar";
import { BulkOrderToolbar } from "@/components/orders/BulkOrderToolbar";
import { DeliverOrderDialog } from "@/components/orders/DeliverOrderDialog";
import { PaymentDetailsDialog } from "@/components/orders/PaymentDetailsDialog";
import { OrderCostDialog } from "@/components/orders/OrderCostDialog";
import { OrderLabJobsCard } from "@/components/orders/details/OrderLabJobsCard";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import { useAuth } from "@/lib/auth-context";
import { StockPagination } from "@/components/inventory/StockPagination";
import { OrderService, type BulkOrderResult, type DeliveryStatus } from "@/services/order.service";
import { UserService } from "@/services/user.service";
import { ApiInvoice } from "@/types/order";
import { fetchClient, requestKey, rememberResponse, rememberedResponse } from "@/lib/api-client";
import { ordersListEndpoint, readOrdersPage, type OrdersView } from "@/lib/orders/list";
import { useServedFresh, type Served } from "@/lib/served";

export type { OrdersView } from "@/lib/orders/list";
export type OrdersResponse = { data?: unknown; meta?: { totalRecords?: number } };

const VIEWS: Record<OrdersView, { title: string; heading: string; description: string }> = {
  all: { title: "Sales History", heading: "All Orders", description: "Every bill: search, filter by date, staff or product, print and collect." },
  pending: { title: "Pending Orders", heading: "Pending Orders", description: "Orders with a balance due or still to be delivered. Collect the balance and hand over from here." },
  invoices: { title: "Invoices", heading: "Settled Invoices", description: "Fully paid bills." },
};

/**
 * The sales history, shared by Order History (/orders), Pending Orders
 * (/orders/pending) and Invoices (/invoices). One table, one set of filters;
 * the view only fixes which bills are included, like the reference ERP's
 * Sales History / Pending Orders screens.
 */
export function OrdersListPage(props: { view?: OrdersView; served?: Served<OrdersResponse> | null }) {
  return (
    <Suspense fallback={<OrderSkeleton />}>
      <OrdersList {...props} />
    </Suspense>
  );
}

/** One remembered list per view, page, page size and filters, for this person and branch. */
const listKey = (view: OrdersView, page: number, size: number, filters: OrderFilters) => requestKey(`/invoices#${view}#${page}#${size}#${JSON.stringify(filters)}`);

function OrdersList({ view = "all", served = null }: { view?: OrdersView; served?: Served<OrdersResponse> | null }) {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const canSeeCost = user?.role === "ADMIN" || user?.role === "OPTOMETRIST";
  /** Cancelling a bill is for an admin; the server refuses everyone else. */
  const canDelete = user?.role === "ADMIN";
  const isPending = view === "pending";
  const isSettled = view === "invoices";
  const copy = VIEWS[view];

  // The first page comes from the server (page.tsx). Without it, coming back to this list shows the rows it showed
  // last time (same view, page and filters) while they load again.
  const [shownBefore] = useState(() =>
    served
      ? readOrdersPage(served.data)
      : typeof window === "undefined"
        ? null
        : rememberedResponse<{ data: ApiInvoice[]; total: number }>(listKey(view, 1, 10, { ...DEFAULT_ORDER_FILTERS, search: searchParams.get("search") || "" }))
  );
  // The server has just loaded the first page: the first load in the browser is skipped (lib/served).
  const servedNow = useServedFresh(served);
  const skipLoad = useRef(servedNow);
  const [orders, setOrders] = useState<ApiInvoice[]>(shownBefore?.data || []);
  const [totalItems, setTotalItems] = useState(shownBefore?.total || 0);
  const [isLoading, setIsLoading] = useState(!served);
  const [isProcessingBulk, setIsProcessingBulk] = useState(false);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const [filters, setFilters] = useState<OrderFilters>(() => ({ ...DEFAULT_ORDER_FILTERS, search: searchParams.get("search") || "" }));
  const [settings, setSettings] = useState<ApiSettings | null>(null);
  const [staff, setStaff] = useState<{ id: string; fullName: string }[]>([]);

  // Selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Dialogs
  const [deliverFor, setDeliverFor] = useState<ApiInvoice | null>(null);
  const [paymentsFor, setPaymentsFor] = useState<ApiInvoice | null>(null);
  const [rxFor, setRxFor] = useState<ApiInvoice | null>(null);
  const [costFor, setCostFor] = useState<ApiInvoice | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const updateFilters = (patch: Partial<OrderFilters>) => { setFilters((f) => ({ ...f, ...patch })); setCurrentPage(1); };
  const clearFilters = () => { setFilters((f) => ({ ...DEFAULT_ORDER_FILTERS, search: f.search, sortBy: f.sortBy, sortDirection: f.sortDirection })); setCurrentPage(1); };
  const triggerRefresh = useCallback(() => setRefresh((r) => r + 1), []);

  useEffect(() => {
    let alive = true;
    UserService.getStaff()
      .then((rows) => { if (alive) setStaff(rows); })
      .catch(() => {});
    SettingsService.getSettings().then((s) => { if (alive) setSettings(s); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (skipLoad.current && shownBefore) {
      skipLoad.current = false;
      rememberResponse(listKey(view, currentPage, pageSize, filters), shownBefore);
      return;
    }
    skipLoad.current = false;
    let alive = true;
    const timer = setTimeout(async () => {
      setIsLoading(true);
      setError(false);
      try {
        // The same request the server page makes for the first page (lib/orders/list).
        const { data, total } = readOrdersPage(await fetchClient<OrdersResponse>(ordersListEndpoint(view, currentPage, pageSize, filters)));
        if (!alive) return;
        setOrders(data);
        setTotalItems(total);
        rememberResponse(listKey(view, currentPage, pageSize, filters), { data, total });
      } catch {
        if (alive) setError(true);
      } finally {
        if (alive) setIsLoading(false);
      }
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [currentPage, pageSize, filters, refresh, view, shownBefore]);

  // Bulk actions
  const handleSelectToggle = (id: string) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const handleSelectAll = (checked: boolean) => setSelectedIds(checked ? orders.map((o) => o.id) : []);
  const handleClearSelection = () => setSelectedIds([]);

  /** Says how many bills were changed and why the others were not; those stay selected. */
  const runBulk = async (change: Promise<BulkOrderResult>, did: string) => {
    setIsProcessingBulk(true);
    const { done, failed } = await change;
    if (done) toast.success(`${done} order${done === 1 ? "" : "s"} ${did}`);
    if (failed.length) {
      const numberOf = (id: string) => orders.find((o) => o.id === id)?.invoiceNumber || "Order";
      toast.error(`${failed.length} not changed. ${failed.slice(0, 3).map((f) => `${numberOf(f.id)}: ${f.message}`).join(". ")}`);
    }
    setSelectedIds(failed.map((f) => f.id));
    triggerRefresh();
    setIsProcessingBulk(false);
  };

  const handleBulkDelete = () => {
    if (!confirm(`Are you sure you want to delete ${selectedIds.length} orders?`)) return;
    void runBulk(OrderService.bulkDeleteOrders(selectedIds), "cancelled");
  };

  const handleBulkStatusUpdate = (status: DeliveryStatus) => void runBulk(OrderService.bulkUpdateOrderStatus(selectedIds, status), `marked as ${status.toLowerCase()}`);

  const handleDeleteSingle = async (id: string) => {
    if (!confirm("Are you sure you want to cancel/delete this order?")) return;
    try {
      await OrderService.voidOrder(id);
      toast.success("Order cancelled");
      // The row changes at once; the list is then read again behind it.
      setOrders((prev) => (view === "pending" ? prev.filter((o) => String(o.id) !== String(id)) : prev.map((o) => (String(o.id) === String(id) ? { ...o, status: "VOID" } : o))));
      triggerRefresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not cancel this order");
    }
  };

  const handleSort = (column: string) => {
    setFilters((f) => (f.sortBy === column ? { ...f, sortDirection: f.sortDirection === "asc" ? "desc" : "asc" } : { ...f, sortBy: column, sortDirection: "asc" }));
    setCurrentPage(1);
  };

  const totalPages = Math.ceil(totalItems / pageSize);

  return (
    <PageContainer title={copy.title} description={copy.description}>
      <ProductHeader title={copy.heading} action={{ label: "Create Order", href: "/orders/create" }} />

      <div className="flex border-b border-border mb-6 mt-2">
        {([
          { href: "/orders", label: "All Orders", active: view === "all" },
          { href: "/orders/pending", label: "Pending Orders", active: isPending },
          { href: "/invoices", label: "Invoices", active: isSettled },
        ]).map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={`px-6 py-3 border-b-2 font-medium text-sm transition-colors ${tab.active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"}`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      <div className="flex flex-col gap-4 mb-6 mt-6">
        <OrderToolbar
          filters={filters}
          onChange={updateFilters}
          onClearFilters={clearFilters}
          staff={staff}
          hidePaymentStatus={isSettled}
        />

        <BulkOrderToolbar
          selectedCount={selectedIds.length}
          onClearSelection={handleClearSelection}
          onBulkDelete={canDelete ? handleBulkDelete : undefined}
          onBulkStatusUpdate={handleBulkStatusUpdate}
          isProcessing={isProcessingBulk}
        />
      </div>

      {error ? (
        <div className="p-4 rounded bg-destructive/10 text-destructive border border-destructive/20 mb-4 flex flex-col items-center">
          <p>Failed to load orders. Please try again.</p>
          <button className="mt-2 text-sm underline" onClick={triggerRefresh}>Retry</button>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg shadow-sm">
          {isLoading && orders.length === 0 ? (
            <OrderSkeleton />
          ) : (
            <div className={isLoading ? "opacity-60 transition-opacity" : ""}>
              <OrderTable
                orders={orders}
                onDelete={canDelete ? handleDeleteSingle : undefined}
                onDeliver={setDeliverFor}
                onShowPayments={setPaymentsFor}
                onUpdatePrescription={setRxFor}
                onUpdateCost={canSeeCost ? setCostFor : undefined}
                shop={{ name: settings?.businessName, phone: settings?.phone }}
                onDeliveryStatusChange={async (id, status) => {
                  try {
                    await OrderService.updateDeliveryStatus(id, status);
                    triggerRefresh();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not change the delivery status");
                  }
                }}
                selectedIds={selectedIds}
                onSelectToggle={handleSelectToggle}
                onSelectAll={handleSelectAll}
                sortBy={filters.sortBy}
                sortDirection={filters.sortDirection}
                onSort={handleSort}
              />
              {totalItems > 0 && (
                <StockPagination
                  currentPage={Math.min(currentPage, Math.max(1, totalPages))}
                  totalPages={Math.max(1, totalPages)}
                  pageSize={pageSize}
                  totalItems={totalItems}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={(size) => { setPageSize(size); setCurrentPage(1); }}
                />
              )}
            </div>
          )}
        </div>
      )}

      <DeliverOrderDialog open={!!deliverFor} onOpenChange={(open) => { if (!open) setDeliverFor(null); }} invoice={deliverFor} onDone={triggerRefresh} />
      <PaymentDetailsDialog open={!!paymentsFor} onOpenChange={(open) => { if (!open) setPaymentsFor(null); }} invoice={paymentsFor} />
      <OrderCostDialog invoice={costFor} onClose={() => setCostFor(null)} />
      <Dialog open={!!rxFor} onOpenChange={(open) => { if (!open) setRxFor(null); }}>
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Update prescription: {rxFor?.invoiceNumber}</DialogTitle>
            <DialogDescription>Use the stethoscope button on a lens to change the prescription it is made to. Every change is kept in the order&apos;s edit history.</DialogDescription>
          </DialogHeader>
          {rxFor && <OrderLabJobsCard invoice={rxFor} shopName={settings?.businessName} shopPhone={settings?.phone} onChanged={triggerRefresh} />}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
