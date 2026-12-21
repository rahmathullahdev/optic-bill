"use client";

import dynamic from "next/dynamic";

/**
 * Charts that load after the page is on screen, all from one shared bundle
 * (./all). Import charts from here, never from their own files, or the chart
 * library is built into the page again.
 */
const charts = () => import("./all");

export const RevenueChart = dynamic(() => charts().then((m) => m.RevenueChart), { ssr: false });
export const PaymentStatusChart = dynamic(() => charts().then((m) => m.PaymentStatusChart), { ssr: false });
export const CategoryRevenueChart = dynamic(() => charts().then((m) => m.CategoryRevenueChart), { ssr: false });
/** Customer acquisition trend on the Reports page's Customers tab. */
export const CustomerTrendChart = dynamic(() => charts().then((m) => m.CustomerTrendChart), { ssr: false });
export const RevenueLineChart = dynamic(() => charts().then((m) => m.RevenueLineChart), { ssr: false });
export const TopProductsPieChart = dynamic(() => charts().then((m) => m.TopProductsPieChart), { ssr: false });
export const SalesTrendChart = dynamic(() => charts().then((m) => m.SalesTrendChart), { ssr: false });
export const CategoryBreakdownChart = dynamic(() => charts().then((m) => m.CategoryBreakdownChart), { ssr: false });
export const StockHealthChart = dynamic(() => charts().then((m) => m.StockHealthChart), { ssr: false });
export const CustomerSegmentsChart = dynamic(() => charts().then((m) => m.CustomerSegmentsChart), { ssr: false });
/** Customer growth on Reports → Customers. */
export const CustomerGrowthChart = dynamic(() => charts().then((m) => m.CustomerGrowthChart), { ssr: false });
export const VisitorsAreaChart = dynamic(() => charts().then((m) => m.VisitorsAreaChart), { ssr: false });
