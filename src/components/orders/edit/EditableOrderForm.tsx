import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { CustomerSelector } from "@/components/orders/CustomerSelector";
import { ProductOrderSelector } from "@/components/orders/ProductOrderSelector";
import { InvoiceLineItems, InvoiceLineItem } from "@/components/orders/InvoiceLineItems";
import { ApiCustomer } from "@/types/customer";
import { ApiProduct } from "@/services/product.service";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PaymentStatusBadge } from "@/components/orders/PaymentStatusBadge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PaymentStatus } from "@/types/order";

interface EditableOrderFormProps {
  customerId: string | undefined;
  customer: ApiCustomer | null;
  onCustomerChange: (id: string | undefined, c: ApiCustomer | null) => void;
  
  lineItems: InvoiceLineItem[];
  /** The bill was made without GST. */
  noGst?: boolean;
  onAddProduct: (p: ApiProduct) => void;
  onUpdateQuantity: (productId: string, qty: number) => void;
  onRemoveProduct: (productId: string) => void;
  onChangeLine: (productId: string, patch: Partial<InvoiceLineItem>) => void;
  /** Why the items cannot be changed; empty when they can. */
  itemsLockedReason?: string;
  editReason: string;
  onEditReasonChange: (v: string) => void;

  notes: string;
  onNotesChange: (notes: string) => void;

  dueDate: string;
  onDueDateChange: (date: string) => void;

  deliveryStatus: "PENDING" | "READY" | "DELIVERED" | undefined;
  onDeliveryStatusChange: (status: "PENDING" | "READY" | "DELIVERED") => void;
  
  disabled?: boolean;
}

export function EditableOrderForm({
  customerId,
  customer,
  onCustomerChange,
  lineItems,
  noGst,
  onAddProduct,
  onUpdateQuantity,
  onRemoveProduct,
  onChangeLine,
  itemsLockedReason,
  editReason,
  onEditReasonChange,
  notes,
  onNotesChange,
  dueDate,
  onDueDateChange,
  deliveryStatus,
  onDeliveryStatusChange,
  disabled
}: EditableOrderFormProps) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-4 flex flex-row justify-between items-start">
          <div>
            <CardTitle className="text-lg">Customer & Meta</CardTitle>
            <CardDescription>Update customer association and order details.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Customer</Label>
            <CustomerSelector 
              value={customerId} 
              customer={customer}
              onChange={onCustomerChange} 
              disabled={disabled}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Due Date</Label>
              <Input 
                type="date" 
                value={dueDate ? new Date(dueDate).toISOString().split('T')[0] : ''}
                onChange={(e) => onDueDateChange(e.target.value)}
                disabled={disabled}
              />
            </div>
            <div className="space-y-2">
              <Label>Delivery Status</Label>
              <Select value={deliveryStatus || "PENDING"} onValueChange={(v) => { if (v) onDeliveryStatusChange(v as "PENDING" | "READY" | "DELIVERED"); }} disabled={disabled}>
                <SelectTrigger>
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="READY">Ready</SelectItem>
                  <SelectItem value="DELIVERED">Delivered</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-lg">Order Items{itemsLockedReason ? " (Locked)" : ""}</CardTitle>
            <CardDescription>{itemsLockedReason || "Changes update stock, lab jobs and the balance. Billed items keep the price they were sold at."}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!itemsLockedReason && <ProductOrderSelector onAdd={onAddProduct} disabled={disabled} allowQuickAdd={false} />}
          <div className="pt-2">
            <InvoiceLineItems 
              items={lineItems} 
              noGst={noGst}
              onChangeQuantity={onUpdateQuantity}
              onRemove={onRemoveProduct}
              onChangeDiscount={(id, discountPercent) => onChangeLine(id, { discountPercent })}
              onChangeDiscountAmount={(id, discountAmount) => onChangeLine(id, { discountAmount })}
              onToggleFree={itemsLockedReason ? undefined : (id, nonChargeable) => onChangeLine(id, { nonChargeable })}
              disabled={disabled || !!itemsLockedReason}
            />
          </div>
          {!itemsLockedReason && (
            <div className="space-y-1.5">
              <Label htmlFor="order-edit-reason">Reason for changing items</Label>
              <Input id="order-edit-reason" value={editReason} onChange={(e) => onEditReasonChange(e.target.value)} placeholder="Optional, kept in the edit history" disabled={disabled} />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">Notes</CardTitle>
          <CardDescription>Add or update internal notes or customer-facing terms.</CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea 
            placeholder="Enter notes..." 
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            disabled={disabled}
            className="min-h-[100px]"
          />
        </CardContent>
      </Card>
    </div>
  );
}

