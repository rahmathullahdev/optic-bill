import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search } from "lucide-react";

const LABELS: Record<string, string> = {
  PURCHASE: "Purchase", PURCHASE_EDIT: "Purchase edited", PURCHASE_CANCEL: "Purchase cancelled", PURCHASE_RETURN: "Purchase return", SALE: "Sale", SALE_EDIT: "Bill edited", RETURN: "Sales return",
  ADJUSTMENT: "Adjustment", ADJUSTMENT_ADD: "Stock added", ADJUSTMENT_SUBTRACT: "Stock reduced",
};
const movementLabel = (type: string) => LABELS[type] || type.charAt(0) + type.slice(1).toLowerCase().replace(/_/g, " ");

interface HistoryFiltersProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  typeFilter: string;
  onTypeFilterChange: (value: string) => void;
  /** Kinds of movement on record. */
  types: string[];
}

export function HistoryFilters({
  searchQuery,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  types,
}: HistoryFiltersProps) {
  return (
    <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center mb-6">
      <div className="flex-1 w-full md:max-w-sm relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input 
          placeholder="Product, SKU, bill number or note" 
          className="pl-9"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>
      <div className="flex items-center gap-2 w-full md:w-auto">
        <Select value={typeFilter} onValueChange={(v: string | null) => { if (v) onTypeFilterChange(v) }}>
          <SelectTrigger id="movement-type" className="w-[200px]">
            <SelectValue>{typeFilter === "all" ? "All Movements" : movementLabel(typeFilter)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Movements</SelectItem>
            {types.map((t) => <SelectItem key={t} value={t}>{movementLabel(t)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
