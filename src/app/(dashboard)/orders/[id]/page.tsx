"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import { useParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { OrderService } from "@/services/order.service";
import { CustomerService } from "@/services/customer.service";
import { ApiInvoice } from "@/types/order";
import { ApiCustomer } from "@/types/customer";
import { ArrowLeft, FileText } from "lucide-react";
import { OrderLabJobsCard } from "@/components/orders/details/OrderLabJobsCard";
import { OrderReturnsCard, OrderReturn, returnedByProduct } from "@/components/orders/details/OrderReturnsCard";
import { fetchClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import Link from "next/link";

import { OrderHeader } from "@/components/orders/details/OrderHeader";
import { CustomerInvoiceCard } from "@/components/orders/details/CustomerInvoiceCard";
import { OrderItemsTable } from "@/components/orders/details/OrderItemsTable";
import { InvoiceSummary } from "@/components/orders/details/InvoiceSummary";
import { OrderChangesCard } from "@/components/orders/details/OrderChangesCard";
import { PaymentTimeline } from "@/components/orders/details/PaymentTimeline";
import { OrderActionsBar } from "@/components/orders/details/OrderActionsBar";
import { PrintableInvoice } from "@/components/orders/print/PrintableInvoice";
import { InvoicePrintToolbar } from "@/components/orders/print/InvoicePrintToolbar";
import { PrintableReceipt } from "@/components/invoices/PrintableReceipt";
import { PaymentSummaryCard } from "@/components/orders/payment/PaymentSummaryCard";
import { PaymentHistoryList } from "@/components/orders/payment/PaymentHistoryList";
import { PaymentEntryModal } from "@/components/orders/payment/PaymentEntryModal";
import { SettingsService, ApiSettings } from "@/services/settings.service";
import { OpticsLoader } from "@/components/ui/optics-loader";

export default function OrderDetailsPage() {
  const { id } = useParams() as { id: string };
  const [invoice, setInvoice] = useState<ApiInvoice | null>(null);
  const [customer, setCustomer] = useState<ApiCustomer | null>(null);
  const [settings, setSettings] = useState<ApiSettings | null>(null);
  const [returns, setReturns] = useState<OrderReturn[]>([]);
  const printRef = useRef<HTMLDivElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refetchTick, setRefetchTick] = useState(0);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentModalIsFull, setPaymentModalIsFull] = useState(true);

  const handleRecordPayment = (isFull: boolean) => {
    setPaymentModalIsFull(isFull);
    setPaymentModalOpen(true);
  };

  useEffect(() => {
    let isMounted = true;
    
    const fetchData = async () => {
      try {
        setIsLoading(true);
        // 1. Fetch Invoice
        const invoiceData = await OrderService.getOrderById(id);
        if (!isMounted) return;
        setInvoice(invoiceData);
        
        // 2. Fetch Customer if customerId exists
        if (invoiceData.customerId) {
          try {
            const customerData = await CustomerService.getCustomerById(invoiceData.customerId);
            if (isMounted) setCustomer(customerData);
          } catch (err) {
            console.error("Failed to fetch customer", err);
          }
        }
        
        // 3. Sales returns recorded against this order
        try {
          const res = await fetchClient<{ success: boolean; data: OrderReturn[] }>(`/sales-returns?invoiceId=${encodeURIComponent(invoiceData.id)}`);
          if (isMounted) setReturns(res.data || []);
        } catch (err) {
          console.error("Failed to fetch returns", err);
        }
        
        // 4. Fetch store settings for printing headers
        try {
          const settingsData = await SettingsService.getSettings();
          if (isMounted) setSettings(settingsData);
        } catch (err) {
          console.error("Failed to fetch settings", err);
        }
        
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
    if (!invoice?.lines) return [];
    return invoice.lines.map((line) => ({
      product: {
        id: line.productId,
        name: line.productName || `Item ${line.productId}`,
        sku: line.productSku,
        sellingPrice: line.unitPrice,
      } as any,
      quantity: line.quantity,
    }));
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
              <Link href={`/orders/${invoice.id}/order-form`} target="_blank" data-testid="order-form-link">
                <FileText className="mr-2 h-4 w-4" />
                Order Form
              </Link>
            </Button>
          )}
          {invoice && <InvoicePrintToolbar printRef={printRef} receiptRef={receiptRef} invoiceNumber={invoice.invoiceNumber || String(invoice.id)} invoiceId={invoice.id} />}
          {invoice && <OrderActionsBar invoice={invoice} onRecordPayment={() => handleRecordPayment(true)} />}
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

                {(returns.length > 0 || !["VOID", "DRAFT"].includes(String(invoice.status))) && (
                  <OrderReturnsCard invoice={invoice} returns={returns} />
                )}

                <OrderLabJobsCard
                  invoice={invoice}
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
                        <Link href={`/prescriptions/${invoice.prescriptionId}`} className="font-medium text-primary hover:underline">
                          Rx #{invoice.prescriptionId}
                        </Link>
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
