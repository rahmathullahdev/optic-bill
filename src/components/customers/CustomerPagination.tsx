"use client";

import { Table } from "@tanstack/react-table";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiCustomer } from "@/types/customer";

interface CustomerPaginationProps {
  table: Table<ApiCustomer>;
  totalItems: number;
}

export function CustomerPagination({ table, totalItems }: CustomerPaginationProps) {
  const pageIndex = table.getState().pagination.pageIndex;
  const pageSize = table.getState().pagination.pageSize;
  const pageCount = table.getPageCount();

  const startRow = pageIndex * pageSize + 1;
  const endRow = Math.min((pageIndex + 1) * pageSize, totalItems);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between px-2 py-3 gap-4">
      <div className="text-sm text-muted-foreground whitespace-nowrap">
        Showing <span className="font-medium text-foreground">{totalItems > 0 ? startRow : 0}</span> to <span className="font-medium text-foreground">{endRow}</span> of <span className="font-medium text-foreground">{totalItems}</span> customers
        {Object.keys(table.getState().rowSelection).length > 0 && (
          <span>
            {" "}
            ({Object.keys(table.getState().rowSelection).length} selected)
          </span>
        )}
      </div>
      
      <div className="flex flex-wrap items-center gap-4 sm:gap-6 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <p className="text-sm font-medium text-muted-foreground whitespace-nowrap">Rows per page</p>
          <Select
            value={`${pageSize}`}
            onValueChange={(value) => {
              if (value) table.setPageSize(Number(value));
            }}
          >
            <SelectTrigger className="h-8 w-[70px]">
              <SelectValue placeholder={pageSize} />
            </SelectTrigger>
            <SelectContent side="top">
              {[10, 25, 50, 100].map((size) => (
                <SelectItem key={size} value={`${size}`}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        
        <div className="flex min-w-[96px] items-center justify-center text-sm font-medium whitespace-nowrap shrink-0">
          Page {pageIndex + 1} of {Math.max(1, pageCount)}
        </div>
        
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            className="hidden h-8 w-8 p-0 lg:flex"
            onClick={() => table.setPageIndex(0)}
            disabled={!table.getCanPreviousPage()}
          >
            <span className="sr-only">Go to first page</span>
            <ChevronsLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            className="h-8 w-8 p-0"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <span className="sr-only">Go to previous page</span>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            className="h-8 w-8 p-0"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            <span className="sr-only">Go to next page</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            className="hidden h-8 w-8 p-0 lg:flex"
            onClick={() => table.setPageIndex(pageCount - 1)}
            disabled={!table.getCanNextPage()}
          >
            <span className="sr-only">Go to last page</span>
            <ChevronsRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
