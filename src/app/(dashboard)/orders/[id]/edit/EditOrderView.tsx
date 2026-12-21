"use client";

import { useServed, type Served } from "@/lib/served";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { OrderService } from "@/services/order.service";
import { CustomerService } from "@/services/customer.service";
import { ApiInvoice, InvoiceEditItem, InvoiceEditTotals } from "@/types/order";
import { useAuth } from "@/lib/auth-context";
import { ApiCustomer } from "@/types/customer";
import { toast } from "sonner";
import { lineDetails } from "@/lib/invoices/line-detail";
import { InvoiceLineItem } from "@/components/orders/InvoiceLineItems";

import { EditableOrderForm } from "@/components/orders/edit/EditableOrderForm";
import { EditSummaryPanel } from "@/components/orders/edit/EditSummaryPanel";
import { UnsavedChangesDialog } from "@/components/orders/edit/UnsavedChangesDialog";
import { OpticsLoader } from "@/components/ui/optics-loader";

const toEditItems = (items: InvoiceLineItem[]): InvoiceEditItem[] => items.map((i) => ({
  productId: i.product.id, quantity: i.quantity, discountPercent: i.discountPercent || 0, discountAmount: i.discountAmount || 0, nonChargeable: !!i.nonChargeable,
}));

export type EditOrderBundle = { invoice: ApiInvoice; customer: ApiCustomer | null };

/**
 * The order arrives with the page (page.tsx), so the form fills without a request; it is still filled in an effect,
 * because a draft in localStorage (which only the browser has) takes precedence over it.
 */
export function EditOrderView({ id, served }: { id: string; served: Served<EditOrderBundle> | null }) {
  const { user } = useAuth();
  const { data: first, fresh } = useServed(served);
  const router = useRouter();
  
  const [originalInvoice, setOriginalInvoice] = useState<ApiInvoice | null>(null);
  
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(false);
  
  // State for unsaved changes warning
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);

  // Form State
  const [customerId, setCustomerId] = useState<string | undefined>(undefined);
  const [customer, setCustomer] = useState<ApiCustomer | null>(null);
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [deliveryStatus, setDeliveryStatus] = useState<"PENDING" | "READY" | "DELIVERED">("PENDING");
  const [editReason, setEditReason] = useState("");
  /** The server's totals (or objection) for the items as currently typed. */
  const [preview, setPreview] = useState<{ key: string; totals?: InvoiceEditTotals; problem?: string } | null>(null);



  useEffect(() => {
    let isMounted = true;
    
    const fetchData = async () => {
      try {
        setIsLoading(true);
        const invoiceData = fresh && first ? first.invoice : await OrderService.getOrderById(id);
        if (!isMounted) return;
        setOriginalInvoice(invoiceData);
        
        // Check for local draft to prevent overwriting
        const draftJson = localStorage.getItem(`order_edit_draft_${id}`);
        let hasDraft = false;
        if (draftJson) {
          try {
            const draft = JSON.parse(draftJson);
            setCustomerId(draft.customerId ? String(draft.customerId) : undefined);
            setCustomer(draft.customer);
            setNotes(draft.notes !== undefined ? draft.notes : "");
            setDueDate(draft.dueDate !== undefined ? draft.dueDate : "");
            setDeliveryStatus(draft.deliveryStatus || invoiceData.deliveryStatus || "PENDING");
            if (draft.lineItems) {
              setLineItems(draft.lineItems);
            }
            hasDraft = true;
          } catch(e) {}
        }

        if (!hasDraft) {
          // Populate local state from backend ONLY if no draft exists
          setCustomerId(invoiceData.customerId ? String(invoiceData.customerId) : undefined);
          setNotes(invoiceData.notes || "");
          setDueDate(invoiceData.dueDate ? new Date(invoiceData.dueDate).toISOString().split('T')[0] : "");
          setDeliveryStatus(invoiceData.deliveryStatus || "PENDING");

          // Fetch Customer
          if (fresh && first) {
            if (first.customer && isMounted) setCustomer(first.customer);
          } else if (invoiceData.customerId) {
            try {
              const customerData = await CustomerService.getCustomerById(invoiceData.customerId);
              if (isMounted) setCustomer(customerData);
            } catch (err) {
              console.error("Failed to fetch customer", err);
            }
          }
          
          // Load items from snapshot data rather than live products
          if (invoiceData.lines && invoiceData.lines.length > 0) {
            try {
              const items: InvoiceLineItem[] = [];
              for (const line of invoiceData.lines) {
                items.push({ 
                  product: {
                    id: line.productId,
                    name: line.productName || `Item ${line.productId}`,
                    sku: line.productSku || "",
                    sellingPrice: line.unitPrice,
                    gstPercent: line.gstPercent,
                  } as any, 
                  quantity: line.quantity,
                  discountPercent: line.discountPercent || 0,
                  discountAmount: line.flatDiscount || 0,
                  nonChargeable: !!line.nonChargeable,
                  details: lineDetails(line),
                });
              }
              if (isMounted) setLineItems(items);
            } catch (err) {
              console.error("Failed to parse invoice lines", err);
            }
          }
        }
        
      } catch (err) {
        if (isMounted) setError(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchData();
    return () => { isMounted = false; };
  }, [id, fresh, first]);

  const itemsKey = JSON.stringify(toEditItems(lineItems));
  const itemsChanged = !!originalInvoice && itemsKey !== JSON.stringify((originalInvoice.lines || []).map((l) => ({
    productId: l.productId, quantity: l.quantity, discountPercent: l.discountPercent || 0, discountAmount: l.flatDiscount || 0, nonChargeable: !!l.nonChargeable,
  })));
  const itemsLockedReason = user?.role !== "ADMIN" ? "Only an admin can change the items after checkout."
    : ["VOID", "CANCELLED", "REFUNDED"].includes(String(originalInvoice?.status)) ? "This bill is closed."
    : originalInvoice?.hasReturns || Number(originalInvoice?.returnedAmount) > 0 ? "Items were already returned on this bill."
    : "";

  // Totals always come from the server, which prices the bill the same way
  // checkout does (offers, coupon, cart discount, GST, rounding).
  useEffect(() => {
    if (!itemsChanged || itemsKey === "[]") return;
    let alive = true;
    const timer = setTimeout(() => {
      OrderService.editItems(id, JSON.parse(itemsKey), { preview: true })
        .then((totals) => { if (alive) setPreview({ key: itemsKey, totals }); })
        .catch((e: any) => { if (alive) setPreview({ key: itemsKey, problem: e?.data?.message || e?.message || "These items cannot be saved" }); });
    }, 400);
    return () => { alive = false; clearTimeout(timer); };
  }, [id, itemsChanged, itemsKey]);
  const currentPreview = itemsChanged && preview?.key === itemsKey ? preview : null;

  // Derive dirty state directly — no need for useState + useEffect
  const isDirty = useMemo(() => {
    if (!originalInvoice) return false;
    const notesChanged = notes !== (originalInvoice.notes || "");
    const dueDateChanged = dueDate !== (originalInvoice.dueDate ? new Date(originalInvoice.dueDate).toISOString().split('T')[0] : "");
    const customerChanged = customerId !== originalInvoice.customerId;
    const deliveryStatusChanged = deliveryStatus !== (originalInvoice.deliveryStatus || "PENDING");
    return notesChanged || dueDateChanged || customerChanged || deliveryStatusChanged || itemsChanged;
  }, [notes, dueDate, customerId, deliveryStatus, itemsChanged, originalInvoice]);

  // Save/clear draft whenever dirty state changes
  useEffect(() => {
    if (!originalInvoice) return;
    if (isDirty) {
      localStorage.setItem(`order_edit_draft_${id}`, JSON.stringify({
        customerId,
        customer,
        notes,
        dueDate,
        deliveryStatus,
        lineItems
      }));
    } else {
      localStorage.removeItem(`order_edit_draft_${id}`);
    }
  }, [isDirty, notes, dueDate, customerId, deliveryStatus, lineItems, originalInvoice, id, customer]);

  // Live Math
  const shown = currentPreview?.totals;
  const subtotal = shown?.subtotal ?? originalInvoice?.subtotal ?? 0;
  const discountTotal = shown?.discountTotal ?? originalInvoice?.discountTotal ?? 0;
  const taxTotal = shown?.taxTotal ?? originalInvoice?.taxTotal ?? 0;
  const amountPaid = originalInvoice?.amountPaid || 0;
  const grandTotal = shown?.grandTotal ?? originalInvoice?.grandTotal ?? 0;
  const balanceDue = shown?.balanceAmount ?? originalInvoice?.balanceAmount ?? Math.max(0, grandTotal - amountPaid);
  const problem = currentPreview?.problem || (itemsChanged && lineItems.length > 0 && !currentPreview ? "Checking the new total…" : undefined);

  const handleSave = async () => {
    if (lineItems.length === 0) {
      toast.error("Order must contain at least one item.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: Partial<ApiInvoice> = {
        customerId,
        notes,
        dueDate,
        deliveryStatus,
      };

      if (itemsChanged) await OrderService.editItems(id, toEditItems(lineItems), { reason: editReason });
      await OrderService.updateOrder(id, payload);
      localStorage.removeItem(`order_edit_draft_${id}`);
      toast.success("Order updated successfully");
      router.push(`/orders/${id}`);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Failed to update order");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    if (!originalInvoice) return;
    setCustomerId(originalInvoice.customerId);
    setNotes(originalInvoice.notes || "");
    setDueDate(originalInvoice.dueDate || "");
    setDeliveryStatus(originalInvoice.deliveryStatus || "PENDING");
    localStorage.removeItem(`order_edit_draft_${id}`);
    window.location.reload();
  };

  const handleCancel = () => {
    if (isDirty) {
      setPendingNavigation(`/orders/${id}`);
      setShowUnsavedDialog(true);
    } else {
      router.push(`/orders/${id}`);
    }
  };

  const handleConfirmLeave = () => {
    setShowUnsavedDialog(false);
    if (pendingNavigation) {
      router.push(pendingNavigation);
    }
  };

  return (
    <PageContainer title={`Edit Order: ${originalInvoice?.invoiceNumber || id}`} description="Modify an existing order or invoice.">
      <ProductHeader title={`Edit Order ${originalInvoice?.invoiceNumber || ""}`} />

      {isLoading ? (
        <div className="flex justify-center items-center p-20">
            <OpticsLoader size="lg" label="Loading order details..." />
          </div>
      ) : error || !originalInvoice ? (
        <div className="bg-destructive/10 text-destructive border border-destructive/20 p-8 rounded-lg text-center max-w-2xl mx-auto mt-6">
          <h2 className="text-xl font-semibold mb-2">Invoice Not Found</h2>
          <p className="mb-6">The requested invoice could not be loaded or does not exist.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
          <div className="lg:col-span-2">
            <EditableOrderForm 
              customerId={customerId}
              customer={customer}
              onCustomerChange={(id, c) => {
                setCustomerId(id);
                setCustomer(c);
              }}
              lineItems={lineItems}
              noGst={originalInvoice?.taxMode === "NONE"}
              onAddProduct={(product) => {
                setLineItems((prev) => {
                  const existing = prev.find(i => i.product.id === product.id);
                  if (existing) {
                    return prev.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
                  }
                  return [...prev, { product, quantity: 1 }];
                });
              }}
              onUpdateQuantity={(productId, qty) => {
                setLineItems((prev) => prev.map(i => i.product.id === productId ? { ...i, quantity: qty } : i));
              }}
              onRemoveProduct={(productId) => {
                setLineItems((prev) => prev.filter(i => i.product.id !== productId));
              }}
              onChangeLine={(productId, patch) => {
                setLineItems((prev) => prev.map(i => i.product.id === productId ? { ...i, ...patch } : i));
              }}
              itemsLockedReason={itemsLockedReason}
              editReason={editReason}
              onEditReasonChange={setEditReason}
              notes={notes}
              onNotesChange={setNotes}
              dueDate={dueDate}
              onDueDateChange={setDueDate}
              deliveryStatus={deliveryStatus}
              onDeliveryStatusChange={setDeliveryStatus}
              disabled={isSubmitting}
            />
          </div>

          <div className="lg:col-span-1">
            <EditSummaryPanel 
              customer={customer}
              itemCount={lineItems.length}
              subtotal={subtotal}
              discountTotal={discountTotal}
              taxTotal={taxTotal}
              grandTotal={grandTotal}
              amountPaid={amountPaid}
              balanceDue={balanceDue}
              isSubmitting={isSubmitting}
              isDirty={isDirty}
              problem={problem}
              dropped={shown?.dropped}
              onSave={handleSave}
              onReset={handleReset}
              onCancel={handleCancel}
            />
          </div>
        </div>
      )}

      <UnsavedChangesDialog 
        open={showUnsavedDialog} 
        onOpenChange={setShowUnsavedDialog}
        onConfirm={handleConfirmLeave}
      />
    </PageContainer>
  );
}

