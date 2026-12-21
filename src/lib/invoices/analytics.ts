/** What GET /api/invoices/analytics returns: the Orders → Analytics page's figures. */
export interface OrderAnalytics {
  /** Every order, before the date and payment filters. */
  allOrders: number;
  kpis: { totalOrders: number; totalRevenue: number; paidInvoices: number; pendingInvoices: number; overdueInvoices: number };
  /** Revenue per day in the viewer's time zone, oldest first; `day` is YYYY-MM-DD. */
  revenueByDay: { day: string; revenue: number }[];
  paymentStatus: { PAID: number; PARTIAL: number; UNPAID: number };
  /** The five customers who spent most. */
  topCustomers: { id: string; name: string; orderCount: number; totalSpent: number }[];
}
