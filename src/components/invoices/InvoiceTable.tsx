"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  ColumnDef,
} from "@tanstack/react-table";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ApiInvoice } from "@/types/invoice";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";
import Link from "next/link";
import { MoreHorizontal, Printer, Eye, XCircle, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InvoiceUrlState } from "@/hooks/useInvoiceUrlState";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { fetchClient } from "@/lib/api-client";
import { getColumnLabel, handleRowClick } from "@/lib/table-utils";
import { StockPagination } from "@/components/inventory/StockPagination";
import { toast } from "sonner";

interface InvoiceTableProps {
  data: ApiInvoice[];
  isLoading?: boolean;
  totalItems: number;
  state: InvoiceUrlState;
  updateState: (updates: Partial<InvoiceUrlState>) => void;
  onVoided?: () => void;
}

export function InvoiceTable({ data, isLoading, totalItems, state, updateState, onVoided }: InvoiceTableProps) {
  const router = useRouter();
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const cancelInvoice = async (id: string) => {
    if (!window.confirm("Cancel this invoice? This will reverse stock where applicable.")) return;
    setCancellingId(id);
    try {
      await fetchClient(`/invoices/${encodeURIComponent(id)}/void`, { method: "POST", data: { reason: "Cancelled from invoice list" } });
      toast.success("Invoice cancelled");
      onVoided?.();
      router.refresh();
    } catch (error: any) {
      toast.error(error.message || "Failed to cancel invoice");
    } finally { setCancellingId(null); }
  };
  
  const handleSort = (field: string) => {
    const currentField = state.sort.split("-")[0];
    const currentDir = state.sort.split("-")[1];
    
    if (currentField === field) {
      updateState({ sort: currentDir === "asc" ? `${field}-desc` : `${field}-asc` });
    } else {
      updateState({ sort: `${field}-desc` });
    }
  };

  const SortIcon = ({ field }: { field: string }) => {
    const currentField = state.sort.split("-")[0];
    const currentDir = state.sort.split("-")[1];
    
    if (currentField !== field) return <ArrowUpDown className="ml-2 h-4 w-4 text-muted-foreground/50" />;
    return currentDir === "asc" ? <ArrowUp className="ml-2 h-4 w-4" /> : <ArrowDown className="ml-2 h-4 w-4" />;
  };

  const columns: ColumnDef<ApiInvoice>[] = [
    {
      accessorKey: "invoiceNumber",
      header: "Invoice #",
      cell: ({ row }) => (
        <div className="font-medium text-foreground">{row.getValue("invoiceNumber")}</div>
      )
    },
    {
      accessorKey: "createdAt",
      header: () => (
        <Button variant="ghost" className="-ml-4 h-8 data-[state=open]:bg-accent" onClick={() => handleSort("date")}>
          Date
          <SortIcon field="date" />
        </Button>
      ),
      cell: ({ row }) => {
        const date = new Date(row.getValue("createdAt"));
        return <div className="text-muted-foreground">{date.toLocaleDateString()}</div>;
      }
    },
    {
      accessorKey: "customerName",
      header: () => (
        <Button variant="ghost" className="-ml-4 h-8 data-[state=open]:bg-accent" onClick={() => handleSort("customer")}>
          Customer
          <SortIcon field="customer" />
        </Button>
      ),
      cell: ({ row }) => {
        return <div className="text-muted-foreground">{row.getValue("customerName")}</div>;
      }
    },
    {
      accessorKey: "grandTotal",
      header: () => (
        <Button variant="ghost" className="-ml-4 h-8 data-[state=open]:bg-accent" onClick={() => handleSort("amount")}>
          Total
          <SortIcon field="amount" />
        </Button>
      ),
      cell: ({ row }) => {
        const amount = Number(row.getValue("grandTotal")) / 100;
        const formatted = new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "INR",
        }).format(amount);
        return <div className="font-medium">{formatted}</div>;
      },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <InvoiceStatusBadge type="invoice" status={row.getValue("status")} />
    },
    {
      accessorKey: "paymentStatus",
      header: "Payment",
      cell: ({ row }) => <InvoiceStatusBadge type="payment" paymentStatus={row.getValue("paymentStatus")} />
    },
    {
      id: "actions",
      cell: ({ row }) => {
        const invoice = row.original;
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 p-0">
                <span className="sr-only">Open menu</span>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Actions</DropdownMenuLabel>
                <DropdownMenuItem asChild>
                  <Link href={`/invoices/${invoice.id}`}>
                    <Eye className="mr-2 h-4 w-4" />
                    View details
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => window.open(`/invoices/${encodeURIComponent(invoice.id)}`, "_blank")}>
                  <Printer className="mr-2 h-4 w-4" />
                  Print
                </DropdownMenuItem>
                {invoice.status !== "CANCELLED" && invoice.status !== "VOID" && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" disabled={cancellingId === invoice.id} onClick={() => cancelInvoice(invoice.id)}>
                      <XCircle className="mr-2 h-4 w-4" />
                      {cancellingId === invoice.id ? "Cancelling..." : "Cancel Invoice"}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      },
    },
  ];

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    // Pagination and sorting are handled server-side now
  });

  const totalPages = Math.max(1, Math.ceil(totalItems / state.size));
  const currentPage = Math.min(state.page + 1, totalPages);

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-border bg-card">
        <Table className="responsive-table">
          <TableHeader className="bg-muted/50">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
               <TableRow>
                 <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                   Loading invoices...
                 </TableCell>
               </TableRow>
            ) : table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                  className="hover:bg-muted/50 cursor-pointer transition-colors"
                  tabIndex={0}
                  onClick={(e) => handleRowClick(e, router, `/invoices/${row.original.id}`)}
                  onKeyDown={(e) => handleRowClick(e, router, `/invoices/${row.original.id}`)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} data-label={getColumnLabel(cell.column)}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  No invoices found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <StockPagination
        currentPage={currentPage}
        totalPages={totalPages}
        pageSize={state.size}
        totalItems={totalItems}
        onPageChange={(page) => updateState({ page: Math.max(0, page - 1) })}
        onPageSizeChange={(size) => updateState({ size, page: 0 })}
      />
    </div>
  );
}

