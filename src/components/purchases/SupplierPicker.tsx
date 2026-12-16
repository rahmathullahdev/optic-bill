"use client";

import { useState } from "react";
import { Building2, Check, PlusCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { VendorQuickAddDialog } from "@/components/vendors/VendorQuickAddDialog";
import { VendorService, ApiVendor } from "@/services/vendor.service";

interface SupplierPickerProps {
  value?: string;
  vendor?: ApiVendor | null;
  onChange: (vendor: ApiVendor | null) => void;
  disabled?: boolean;
  error?: boolean;
  id?: string;
}

/** Searchable supplier picker with inline "Add supplier". */
export function SupplierPicker({ value, vendor, onChange, disabled, error, id = "purchase-supplier" }: SupplierPickerProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [created, setCreated] = useState<ApiVendor[]>([]);
  const selected = vendor || created.find((v) => v.id === value) || null;

  return (
    <>
      <div className="flex gap-2">
        <div className="flex-1 min-w-0">
        <SearchPicker<ApiVendor>
          id={id}
          value={value}
          selectedLabel={selected ? selected.name : value}
          placeholder="Search supplier by name, phone, GST…"
          icon={<Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />}
          searchPlaceholder="Type supplier name, phone or GST number"
          emptyText="No supplier found. Use + to add one."
          disabled={disabled}
          error={error}
          load={(search) => VendorService.getVendors(search)}
          extraItems={created}
          getKey={(v) => v.id}
          onSelect={(v) => onChange(v)}
          contentClassName="w-[300px] sm:w-[420px]"
          renderItem={(v, isSelected) => (
            <>
              <div className="flex flex-col">
                <span className="font-medium">{v.name}</span>
                <span className="text-xs text-muted-foreground">
                  {[v.contactPerson, v.phone, v.gstNumber].filter(Boolean).join(" · ") || v.code || "No contact details"}
                </span>
              </div>
              <Check className={cn("ml-auto h-4 w-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")} />
            </>
          )}
          footer={(close) => (
            <Button
              type="button"
              variant="outline"
              className="w-full justify-start text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
              onClick={() => {
                close();
                setShowAdd(true);
              }}
            >
              <PlusCircle className="mr-2 h-4 w-4" />
              Add new supplier
            </Button>
          )}
        />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          id={`${id}-add`}
          title="Add supplier"
          disabled={disabled}
          onClick={() => setShowAdd(true)}
        >
          <PlusCircle className="h-4 w-4" />
        </Button>
      </div>

      <VendorQuickAddDialog
        open={showAdd}
        onOpenChange={setShowAdd}
        onCreated={(v) => {
          setCreated((prev) => [v, ...prev]);
          onChange(v);
        }}
      />
    </>
  );
}
