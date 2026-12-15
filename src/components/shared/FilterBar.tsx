"use client";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Filter, Download } from "lucide-react";

interface FilterBarProps {
  globalFilter: string;
  setGlobalFilter: (val: string) => void;
  placeholder?: string;
  children?: React.ReactNode;
  onFilterClick?: () => void;
  onExportClick?: () => void;
}

export function FilterBar({ 
  globalFilter, 
  setGlobalFilter, 
  placeholder = "Search...", 
  children,
  onFilterClick,
  onExportClick
}: FilterBarProps) {
  return (
    <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-between items-stretch sm:items-center bg-card p-3 sm:p-4 rounded-lg border border-border shadow-sm mb-4">
      <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 w-full sm:w-auto min-w-0">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={placeholder}
            value={globalFilter}
            onChange={(event) => setGlobalFilter(event.target.value)}
            className="pl-8"
          />
        </div>
        {children}
      </div>
      
      <div className="flex flex-wrap gap-2 w-full sm:w-auto sm:justify-end">
        {onFilterClick && (
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={onFilterClick}>
            <Filter className="h-4 w-4 mr-2" />
            More Filters
          </Button>
        )}
        {onExportClick && (
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={onExportClick}>
            <Download className="h-4 w-4 mr-2" />
            Export
          </Button>
        )}
      </div>
    </div>
  );
}
