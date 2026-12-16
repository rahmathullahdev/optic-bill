"use client";

import { Button } from "@/components/ui/button";
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from "@/components/ui/dropdown-menu";
import { 
  ChevronDown, 
  X, 
  CheckCircle, 
  XCircle, 
  Trash2, 
  Download, 
  CreditCard,
  Tag,
  TicketPercent
} from "lucide-react";
import { BulkActionType } from "./BulkConfirmationModal";

/** Bulk work that opens its own screen instead of the confirm box. */
export type CustomerBulkTask = "export" | "labels" | "cards" | "coupons";

interface BulkActionToolbarProps {
  selectedCount: number;
  onClearSelection: () => void;
  onAction: (action: BulkActionType | CustomerBulkTask) => void;
}

export function BulkActionToolbar({
  selectedCount,
  onClearSelection,
  onAction
}: BulkActionToolbarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className="fixed inset-x-3 bottom-4 sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 z-50 animate-in slide-in-from-bottom-5 fade-in duration-300">
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4 rounded-2xl sm:rounded-full border border-border bg-background/95 backdrop-blur shadow-lg px-3 sm:px-4 py-2 sm:py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
            {selectedCount}
          </span>
          <span className="text-sm font-medium text-muted-foreground">selected</span>
        </div>
        
        <div className="hidden sm:block h-4 w-[1px] bg-border" />
        
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onClearSelection} className="h-8 px-3">
            <X className="mr-2 h-4 w-4" />
            Clear
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-8 px-3">
                Bulk Actions
                <ChevronDown className="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => onAction("activate")}>
                <CheckCircle className="mr-2 h-4 w-4 text-green-600" />
                Activate
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAction("deactivate")}>
                <XCircle className="mr-2 h-4 w-4 text-orange-600" />
                Deactivate
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onAction("cards")}>
                <CreditCard className="mr-2 h-4 w-4" />
                Membership Cards
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAction("labels")}>
                <Tag className="mr-2 h-4 w-4" />
                Address Labels
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAction("coupons")}>
                <TicketPercent className="mr-2 h-4 w-4" />
                Give Coupons
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAction("export")}>
                <Download className="mr-2 h-4 w-4" />
                Export Selected
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onAction("delete")} variant="destructive">
                <Trash2 className="mr-2 h-4 w-4" />
                Delete Selected
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}
