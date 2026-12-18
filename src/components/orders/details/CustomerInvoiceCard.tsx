import { ApiCustomer } from "@/types/customer";
import { UserIcon, PhoneIcon, MailIcon, MapPinIcon } from "lucide-react";

export function CustomerInvoiceCard({
  customer,
  customerName,
  mockName,
}: {
  customer: ApiCustomer | null;
  customerName?: string;
  mockName?: string;
}) {
  const displayName = customer?.fullName || customerName || mockName;

  if (!customer && !displayName) {
    return (
      <div className="bg-card p-6 rounded-lg border border-border shadow-sm h-full">
        <h2 className="text-lg font-semibold mb-4 text-foreground border-b border-border pb-2">Customer Information</h2>
        <div className="flex items-center gap-3 text-muted-foreground py-4">
          <UserIcon className="h-5 w-5" />
          <p className="italic">Walk-in Customer / No details</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card p-6 rounded-lg border border-border shadow-sm h-full">
      <h2 className="text-lg font-semibold mb-4 text-foreground border-b border-border pb-2">Customer Information</h2>
      
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <UserIcon className="h-5 w-5 text-muted-foreground mt-0.5" />
          <div>
            <p className="font-medium text-foreground">{displayName}</p>
            {customer?.customerCode && <p className="text-sm text-muted-foreground">ID: {customer.customerCode}</p>}
          </div>
        </div>
        
        {customer?.phone && (
          <div className="flex items-center gap-3">
            <PhoneIcon className="h-5 w-5 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{customer.phone}</p>
          </div>
        )}
        
        {customer?.email && (
          <div className="flex items-center gap-3 min-w-0">
            <MailIcon className="h-5 w-5 text-muted-foreground shrink-0" />
            <p className="text-sm text-muted-foreground break-all min-w-0">{customer.email}</p>
          </div>
        )}
        
        {customer?.address && (
          <div className="flex items-start gap-3">
            <MapPinIcon className="h-5 w-5 text-muted-foreground mt-0.5" />
            <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{customer.address}</p>
          </div>
        )}
      </div>
    </div>
  );
}
