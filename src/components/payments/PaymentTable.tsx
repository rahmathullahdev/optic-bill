"use client";

import { useMemo, useState } from "react";
import {
  flexRender, getCoreRowModel, useReactTable, getPaginationRowModel,
  getSortedRowModel, SortingState, getFilteredRowModel, ColumnDef,
} from "@tanstack/react-table";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Payment } from "@/types/payment";
import { PaymentMethodBadge, PaymentStatusBadge } from "./PaymentBadges";
import { FilterBar } from "@/components/shared/FilterBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RecordLink } from "@/components/shared/RecordLink";
import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { getColumnLabel, handleRowClick } from "@/lib/table-utils";
import { DataTablePagination } from "@/components/tables/DataTablePagination";
import { DateRangeFields, datesFor, inDates } from "@/components/accounts/DateRange";
import { formatCurrency } from "@/lib/utils";

interface PaymentTableProps { data: Payment[]; }

export function PaymentTable({ data }: PaymentTableProps) {
  const router = useRouter();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dates, setDates] = useState(() => datesFor("all"));

  const filteredData = useMemo(() => data.filter((p: any) => {
    const method = p.paymentMethod || p.method;
    return inDates(p.createdAt, dates) && (methodFilter === "all" || method === methodFilter) && (statusFilter === "all" || (p.status || "COMPLETED") === statusFilter);
  }), [data, methodFilter, statusFilter, dates]);
  // Money given back when the bill was cancelled is not money received.
  const total = filteredData.filter((p) => String(p.status) !== "REFUNDED").reduce((s, p) => s + (Number(p.amount) || 0), 0);

  const columns: ColumnDef<Payment>[] = [
    { accessorKey: "referenceNumber", header: "Reference", cell: ({ row }) => <div className="font-medium">{row.original.referenceNumber || "—"}</div> },
    { accessorKey: "invoiceNumber", header: "Invoice", cell: ({ row }) => <div className="text-muted-foreground">{(row.original as any).invoiceNumber || row.original.invoiceId}</div> },
    { accessorKey: "customerName", header: "Customer", cell: ({ row }) => {
      const customer = (row.original as any).customer;
      return <div>{customer?.name || (row.original as any).customerName || "Walk-in"}</div>;
    } },
    { accessorKey: "amount", header: () => <div className="text-right">Amount</div>, cell: ({ row }) => {
      const amount = Number(row.getValue("amount") || 0) / 100;
      return <div className="text-right font-medium text-foreground">₹{amount.toFixed(2)}</div>;
    } },
    { accessorKey: "paymentMethod", header: "Method", cell: ({ row }) => <PaymentMethodBadge method={(row.original as any).paymentMethod || (row.original as any).method} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <PaymentStatusBadge status={row.getValue("status") || "COMPLETED"} /> },
    { accessorKey: "createdAt", header: "Date", cell: ({ row }) => <div className="text-sm">{new Date(row.getValue("createdAt")).toLocaleDateString()}</div> },
    { id: "actions", cell: ({ row }) => (
      <Button variant="ghost" size="sm" asChild>
        <RecordLink href={`/payments/${row.original.id}`}><Eye className="h-4 w-4 mr-2" />View</RecordLink>
      </Button>
    ) },
  ];

  const table = useReactTable({
    data: filteredData, columns, getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(), onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel(),
    onGlobalFilterChange: setGlobalFilter, state: { sorting, globalFilter },
  });

  return (
    <div className="space-y-4">
      <FilterBar globalFilter={globalFilter} setGlobalFilter={setGlobalFilter} placeholder="Search payments, invoices...">
        <Select value={methodFilter} onValueChange={(v) => setMethodFilter(v || "all")}>
          <SelectTrigger className="w-full sm:w-[150px]"><SelectValue placeholder="Method" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Methods</SelectItem>
            <SelectItem value="CASH">Cash</SelectItem>
            <SelectItem value="CARD">Card</SelectItem>
            <SelectItem value="UPI">UPI</SelectItem>
            <SelectItem value="BANK_TRANSFER">Bank Transfer</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v || "all")}>
          <SelectTrigger className="w-full sm:w-[150px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="COMPLETED">Completed</SelectItem>
            <SelectItem value="PENDING">Pending</SelectItem>
            <SelectItem value="FAILED">Failed</SelectItem>
            <SelectItem value="REFUNDED">Refunded</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar>
      <div className="flex flex-wrap items-center gap-2">
        <DateRangeFields value={dates} onChange={setDates} allowAll />
        <span className="ml-auto text-sm text-muted-foreground" data-testid="payments-total">{filteredData.length} payment{filteredData.length === 1 ? "" : "s"}, {formatCurrency(total)}</span>
      </div>
      <div className="rounded-md border border-border bg-card">
        <Table className="responsive-table">
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} data-state={row.getIsSelected() && "selected"} className="hover:bg-muted/50 cursor-pointer transition-colors" tabIndex={0}
                onClick={(e) => handleRowClick(e, router, `/payments/${row.original.id}`)}
                onKeyDown={(e) => handleRowClick(e, router, `/payments/${row.original.id}`)}
                onMouseEnter={() => router.prefetch(`/payments/${row.original.id}`)}>
                {row.getVisibleCells().map((cell) => <TableCell key={cell.id} data-label={getColumnLabel(cell.column)}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>)}
              </TableRow>
            )) : (
              <TableRow><TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">No payments found.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <DataTablePagination table={table} />
    </div>
  );
}
