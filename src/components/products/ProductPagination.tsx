"use client";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface ProductPaginationProps {
  page: number;
  size: number;
  totalElements: number;
  onPageChange: (page: number) => void;
  onSizeChange: (size: number) => void;
}

export function ProductPagination({
  page,
  size,
  totalElements,
  onPageChange,
  onSizeChange,
}: ProductPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalElements / size));
  const safePage = Math.min(page, totalPages - 1);
  const startCount = totalElements === 0 ? 0 : safePage * size + 1;
  const endCount = Math.min((safePage + 1) * size, totalElements);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between px-2 gap-4 py-4 border-t border-border mt-4">
      <div className="text-sm text-muted-foreground whitespace-nowrap">
        Showing {startCount} to {endCount} of {totalElements} entries
      </div>
      <div className="flex flex-wrap items-center gap-4 sm:gap-6 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <p className="text-sm font-medium whitespace-nowrap">Items per page</p>
          <Select
            value={`${size}`}
            onValueChange={(value) => { if (value) onSizeChange(Number(value)); }}
          >
            <SelectTrigger className="h-8 w-[70px]">
              <SelectValue placeholder={`${size}`} />
            </SelectTrigger>
            <SelectContent side="top">
              {[10, 20, 30, 50, 100].map((pageSize) => (
                <SelectItem key={pageSize} value={`${pageSize}`}>
                  {pageSize}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-[96px] items-center justify-center text-sm font-medium whitespace-nowrap shrink-0">
          Page {totalElements === 0 ? 0 : safePage + 1} of {totalElements === 0 ? 0 : totalPages}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            className="hidden h-8 w-8 p-0 lg:flex"
            onClick={() => onPageChange(0)}
            disabled={safePage === 0 || totalElements === 0}
          >
            <span className="sr-only">Go to first page</span>
            <ChevronsLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            className="h-8 w-8 p-0"
            onClick={() => onPageChange(safePage - 1)}
            disabled={safePage === 0 || totalElements === 0}
          >
            <span className="sr-only">Go to previous page</span>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            className="h-8 w-8 p-0"
            onClick={() => onPageChange(safePage + 1)}
            disabled={safePage >= totalPages - 1 || totalElements === 0}
          >
            <span className="sr-only">Go to next page</span>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            className="hidden h-8 w-8 p-0 lg:flex"
            onClick={() => onPageChange(totalPages - 1)}
            disabled={safePage >= totalPages - 1 || totalElements === 0}
          >
            <span className="sr-only">Go to last page</span>
            <ChevronsRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
