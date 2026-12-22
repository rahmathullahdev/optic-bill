"use client";

import { useServed, type Served } from "@/lib/served";

import { useEffect, useState, useRef, useMemo } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { OrderService } from "@/services/order.service";
import { CustomerService } from "@/services/customer.service";
import { ApiInvoice } from "@/types/order";
import { ApiCustomer } from "@/types/customer";
import { ArrowLeft, FileText } from "lucide-react";
import { OrderLabJobsCard } from "@/components/orders/details/OrderLabJobsCard";
import type { ApiLabJob } from "@/services/lab-job.service";
import { OrderReturnsCard, OrderReturn, returnedByProduct } from "@/components/orders/details/OrderReturnsCard";
import { fetchClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { NavLink as Link } from "@/components/layout/NavLink";
import { RecordLink } from "@/components/shared/RecordLink";

import { OrderHeader } from "@/components/orders/details/OrderHeader";
import { CustomerInvoiceCard } from "@/components/orders/details/CustomerInvoiceCard";
import { OrderItemsTable } from "@/components/orders/details/OrderItemsTable";
import { InvoiceSummary } from "@/components/orders/details/InvoiceSummary";
import { OrderChangesCard } from "@/components/orders/details/OrderChangesCard";
import { PaymentTimeline } from "@/components/orders/details/PaymentTimeline";
import { OrderActionsBar } from "@/components/orders/details/OrderActionsBar";
import { isOrder } from "@/lib/invoices/stage";
import { printableLines } from "@/lib/invoices/line-detail";
import { PrintableInvoice } from "@/components/orders/print/PrintableInvoice";
import { InvoicePrintToolbar } from "@/components/orders/print/InvoicePrintToolbar";
import { PrintableReceipt } from "@/components/invoices/PrintableReceipt";
import { PaymentSummaryCard } from "@/components/orders/payment/PaymentSummaryCard";
import { PaymentHistoryList } from "@/components/orders/payment/PaymentHistoryList";
import { PaymentEntryModal } from "@/components/orders/payment/PaymentEntryModal";
import { SettingsService, ApiSettings } from "@/services/settings.service";
import { OpticsLoader } from "@/components/ui/optics-loader";

export type OrderDetailsBundle = { invoice: ApiInvoice; customer: ApiCustomer | null; settings: ApiSettings | null; returns: OrderReturn[]; labJobs?: ApiLabJob[] };

/** The order and what goes with it arrive with the page (page.tsx); the browser loads them only when that cannot stand (lib/served). */
export function OrderDetailsView({ id, served }: { id: string; served: Served<OrderDetailsBundle> | null }) {
  const { data: first, fresh } = useServed(served);
  const skipFirstLoad = useRef(fresh);
  const [invoice, setInvoice] = useState<ApiInvoice | null>(first?.invoice ?? null);
  const [customer, setCustomer] = useState<ApiCustomer | null>(first?.customer ?? null);
  const [settings, setSettings] = useState<ApiSettings | null>(first?.settings ?? null);
  const [returns, setReturns] = useState<OrderReturn[]>(first?.returns ?? []);
  const printRef = useRef<HTMLDivElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  
  const [isLoading, setIsLoading] = useState(!first);
  const [error, setError] = useState(false);
  const [refetchTick, setRefetchTick] = useState(0);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentModalIsFull, setPaymentModalIsFull] = useState(true);

  const handleRecordPayment = (isFull: boolean) => {
    setPaymentModalIsFull(isFull);
    setPaymentModalOpen(true);
  };

  useEffect(() => {
    // Loaded on the server already; later ticks (after a payment or an edit) load again.
    if (skipFirstLoad.current) {
      skipFirstLoad.current = false;
      return;
    }
    let isMounted = true;
    
    const fetchData = async () => {
      try {
        setIsLoading(true);
        // Store settings for printing headers do not depend on the order, so they load alongside it.
        const settingsRequest = SettingsService.getSettings().then(
          (settingsData) => { if (isMounted) setSettings(settingsData); },
          (err) => console.error("Failed to fetch settings", err)
        );

        // 1. Fetch Invoice
        const invoiceData = await OrderService.getOrderById(id);
        if (!isMounted) return;
        setInvoice(invoiceData);

        // 2. The customer and the sales returns recorded against this order, together.
        await Promise.all([
          invoiceData.customerId
            ? CustomerService.getCustomerById(invoiceData.customerId).then(
                (customerData) => { if (isMounted) setCustomer(customerData); },
                (err) => console.error("Failed to fetch customer", err)
              )
            : null,
          fetchClient<{ success: boolean; data: OrderReturn[] }>(`/sales-returns?invoiceId=${encodeURIComponent(invoiceData.id)}`).then(
            (res) => { if (isMounted) setReturns(res.data || []); },
            (err) => console.error("Failed to fetch returns", err)
          ),
          settingsRequest,
        ]);
        
      } catch (err) {
        if (isMounted) setError(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    fetchData();
    return () => {
      isMounted = false;
    };
  }, [id, refetchTick]);

  const printableLineItems = useMemo(() => {
    return printableLines(invoice?.lines);
  }, [invoice]);

  return (
    <PageContainer 
      title={`Order ${invoice?.invoiceNumber || `#${id}`}`} 
      description="View invoice details and payment information."
      action={
        <>
          <Button variant="outline" asChild>
            <Link href="/orders">
              <ArrowLeft className="mr-2 h-4 w-4" /> Back to Orders
            </Link>
          </Button>
          {invoice && (
            <Button variant="outline" asChild>
              <RecordLink href={`/orders/${invoice.id}/order-form`} target="_blank" data-testid="order-form-link">
                <FileText className="mr-2 h-4 w-4" />
                Order Form
              </RecordLink>
            </Button>
          )}
          {invoice && <InvoicePrintToolbar printRef={printRef} receiptRef={receiptRef} invoiceNumber={invoice.invoiceNumber || String(invoice.id)} invoiceId={invoice.id} />}
          {invoice && (
            <OrderActionsBar
              invoice={invoice}
              onRecordPayment={() => handleRecordPayment(true)}
              // The page shows the void at once from the server's answer; the bill's lines keep their shape.
              onVoided={(voided) => setInvoice((prev) => prev ? {
                ...prev,
                status: voided.status || "VOID",
                payments: (prev.payments || []).map((p: any) => ({ ...p, status: "REFUNDED" })),
                ...Object.fromEntries(["voidedAt", "voidedBy", "voidReason", "refundAmount"].filter((k) => k in voided).map((k) => [k, (voided as any)[k]])),
              } : prev)}
            />
          )}
        </>
      }
    >
      <div>
        {isLoading ? (
          <div className="flex justify-center items-center p-20">
            <OpticsLoader size="lg" label="Loading order details..." />
          </div>
        ) : error || !invoice ? (
          <div className="bg-destructive/10 text-destructive border border-destructive/20 p-8 rounded-lg text-center max-w-2xl mx-auto">
            <h2 className="text-xl font-semibold mb-2">Invoice Not Found</h2>
            <p className="mb-6">The requested invoice could not be loaded or does not exist.</p>
            <Button variant="outline" asChild>
              <Link href="/orders">Return to Orders List</Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-6 font-sans">
            <OrderHeader invoice={invoice} />
            
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-6">
                <OrderItemsTable lines={invoice.lines || []} returnedByProduct={returnedByProduct(returns)} />

                {(returns.length > 0 || !isOrder(invoice) && !["VOID", "DRAFT"].includes(String(invoice.status))) && (
                  <OrderReturnsCard invoice={invoice} returns={returns} />
                )}

                <OrderLabJobsCard
                  invoice={invoice}
                  initialJobs={fresh ? first?.labJobs : undefined}
                  shopName={settings?.businessName}
                  shopPhone={settings?.phone}
                  onChanged={() => setRefetchTick(t => t + 1)}
                />

                <OrderChangesCard invoice={invoice} />

                {invoice.notes && (
                  <div className="bg-card p-6 rounded-lg border border-border shadow-sm">
                    <h2 className="text-lg font-semibold mb-2 text-foreground border-b border-border pb-2">Notes / Terms</h2>
                    <p className="text-muted-foreground whitespace-pre-wrap">{invoice.notes}</p>
                  </div>
                )}
              </div>
              
              <div className="space-y-6">
                <CustomerInvoiceCard customer={customer} customerName={invoice.customerName} />

                {/* Order Info — delivery date, salesperson, linked prescription */}
                {(invoice.deliveryDate || invoice.salespersonId || invoice.prescriptionId) && (
                  <div className="bg-card p-6 rounded-lg border border-border shadow-sm space-y-3">
                    <h2 className="text-lg font-semibold text-foreground border-b border-border pb-2">Order Info</h2>
                    {invoice.deliveryDate && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Delivery Date</span>
                        <span className="font-medium">
                          {new Date(invoice.deliveryDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                        </span>
                      </div>
                    )}
                    {invoice.salespersonId && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Salesperson</span>
                        <span className="font-medium">Staff #{invoice.salespersonId}</span>
                      </div>
                    )}
                    {invoice.prescriptionId && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Linked Prescription</span>
                        <RecordLink href={`/prescriptions/${invoice.prescriptionId}`} className="font-medium text-primary hover:underline">
                          Rx #{invoice.prescriptionId}
                        </RecordLink>
                      </div>
                    )}
                  </div>
                )}

                <InvoiceSummary invoice={invoice} />

                <PaymentSummaryCard invoice={invoice} onRecordPayment={handleRecordPayment} />
                
                <div className="bg-card p-6 rounded-lg border border-border shadow-sm">
                  <h2 className="text-lg font-semibold mb-4 text-foreground border-b border-border pb-2">Payment History</h2>
                  <PaymentHistoryList payments={invoice.payments || []} />
                </div>
              </div>
            </div>

            {/* Hidden Print Wrapper */}
            <div className="hidden print:block absolute top-0 left-0 w-full bg-white z-[9999]">
              <PrintableInvoice 
                ref={printRef}
                invoice={invoice} 
                customer={customer} 
                lineItems={printableLineItems} 
                settings={settings}
              />
              <div className="page-break" style={{ pageBreakBefore: 'always' }} />
              <PrintableReceipt
                ref={receiptRef}
                invoice={invoice}
                customer={customer}
                lineItems={printableLineItems}
                settings={settings}
              />
            </div>
            
            <PaymentEntryModal 
              open={paymentModalOpen} 
              onOpenChange={setPaymentModalOpen} 
              invoice={invoice} 
              initialIsFull={paymentModalIsFull} 
              onPaymentSuccess={() => setRefetchTick(t => t + 1)}
            />
          </div>
        )}
      </div>
    </PageContainer>
  );
}
