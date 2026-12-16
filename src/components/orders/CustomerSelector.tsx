import { useState } from "react";
import { Check, User, PlusCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { CustomerService } from "@/services/customer.service";
import { ApiCustomer } from "@/types/customer";
import { CustomerQuickAddModal } from "./CustomerQuickAddModal";

interface CustomerSelectorProps {
  value: string | number | undefined;
  customer?: ApiCustomer | null;
  onChange: (customerId: string | undefined, customer: ApiCustomer | null) => void;
  error?: boolean;
  disabled?: boolean;
}

const RECENT_THRESHOLD = 48 * 60 * 60 * 1000; // 48 hours

export function CustomerSelector({ value, customer, onChange, error, disabled }: CustomerSelectorProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [created, setCreated] = useState<ApiCustomer[]>([]);
  const [now] = useState(() => Date.now());

  const selectedCustomer = customer || created.find((c) => c.id === value) || null;

  const group = (items: ApiCustomer[]) => {
    const sorted = [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const recent = sorted.filter((c) => now - new Date(c.createdAt).getTime() < RECENT_THRESHOLD);
    const existing = sorted.filter((c) => now - new Date(c.createdAt).getTime() >= RECENT_THRESHOLD);
    return [
      { heading: recent.length > 0 ? "Recently Added" : undefined, items: recent },
      { heading: recent.length > 0 ? "Existing Customers" : "Customers", items: existing },
    ];
  };

  return (
    <>
      <SearchPicker<ApiCustomer>
        id="pos-customer-search-btn"
        value={value !== undefined && value !== null && value !== "" ? String(value) : undefined}
        selectedLabel={selectedCustomer ? selectedCustomer.fullName : `Customer Selected (ID: ${value})`}
        placeholder="Select Customer (Optional for Walk-in)"
        icon={<User className="h-4 w-4 shrink-0 text-muted-foreground" />}
        searchPlaceholder="Search customers by name, phone..."
        emptyText="No customers found."
        disabled={disabled}
        error={error}
        load={(search) => CustomerService.getCustomers(search, 30)}
        extraItems={created}
        getKey={(c) => String(c.id)}
        group={group}
        onSelect={(c) => onChange(c.id, c)}
        contentClassName="w-[300px] sm:w-[400px]"
        leading={
          <CommandGroup>
            <CommandItem
              value="walk-in"
              onSelect={() => onChange(undefined, null)}
              className="font-medium text-primary cursor-pointer"
            >
              <User className="mr-2 h-4 w-4" />
              Walk-in Customer (Guest)
              <Check className={cn("ml-auto h-4 w-4", !value ? "opacity-100" : "opacity-0")} />
            </CommandItem>
          </CommandGroup>
        }
        renderItem={(c, selected) => (
          <>
            <div className="flex flex-col">
              <span className="font-medium">{c.fullName}</span>
              <span className="text-xs text-muted-foreground">{c.phone || c.email || "No contact info"}</span>
            </div>
            <Check className={cn("ml-auto h-4 w-4 shrink-0", selected ? "opacity-100" : "opacity-0")} />
          </>
        )}
        footer={(close) => (
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
            onClick={() => {
              close();
              setShowAddModal(true);
            }}
          >
            <PlusCircle className="mr-2 h-4 w-4" />
            Create New Customer
          </Button>
        )}
      />

      <CustomerQuickAddModal
        open={showAddModal}
        onOpenChange={setShowAddModal}
        onSuccess={(newCustomer) => {
          setCreated((prev) => [newCustomer, ...prev]);
          onChange(newCustomer.id, newCustomer);
        }}
      />
    </>
  );
}
