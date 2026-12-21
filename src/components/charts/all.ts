/**
 * Every chart in the app, in one module. It is only ever loaded through
 * ./lazy, so the chart library (recharts, about 320 KB) is built as one
 * shared file that the browser downloads once and keeps, instead of one copy
 * per page.
 */
export { RevenueChart } from "@/components/orders/analytics/RevenueChart";
export { PaymentStatusChart } from "@/components/orders/analytics/PaymentStatusChart";
export { CategoryRevenueChart } from "@/components/reports/categories/CategoryRevenueChart";
export { CustomerGrowthChart as CustomerTrendChart } from "@/components/reports/charts/CustomerGrowthChart";
export { RevenueLineChart } from "@/components/reports/charts/RevenueLineChart";
export { TopProductsPieChart } from "@/components/reports/charts/TopProductsPieChart";
export { SalesTrendChart } from "@/components/reports/sales/SalesTrendChart";
export { CategoryBreakdownChart } from "@/components/reports/inventory/CategoryBreakdownChart";
export { StockHealthChart } from "@/components/reports/inventory/StockHealthChart";
export { CustomerSegmentsChart } from "@/components/reports/customers/CustomerSegmentsChart";
export { CustomerGrowthChart } from "@/components/reports/customers/CustomerGrowthChart";
export { VisitorsAreaChart } from "@/components/reports/visitors/VisitorsAreaChart";
