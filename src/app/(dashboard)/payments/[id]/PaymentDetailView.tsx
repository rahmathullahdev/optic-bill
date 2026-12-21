"use client";

import { useServed, type Served } from "@/lib/served";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { PaymentMethodBadge, PaymentStatusBadge } from "@/components/payments/PaymentBadges";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { ArrowLeft, FileText } from "lucide-react";
import { PrintButton } from "@/components/shared/PrintButton";
import { fetchClient } from "@/lib/api-client";

export type PaymentResponse = { success: boolean; data: any };

/** The payment arrives with the page (page.tsx); the browser loads it only when that cannot stand (lib/served). */
export function PaymentDetailView({ id, served }: { id: string; served: Served<PaymentResponse> | null }) {
  const { data: first, fresh } = useServed(served);
  const [payment, setPayment] = useState<any>(first?.data ?? null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id || fresh) return;
    fetchClient<PaymentResponse>(`/payments/${encodeURIComponent(String(id))}`)
      .then((res) => setPayment(res.data))
      .catch((err) => setError(err.message || "Failed to load payment"));
  }, [id, fresh]);

  if (error) return <PageContainer title="Payment Details"><div className="rounded border border-destructive/30 bg-destructive/10 p-4 text-destructive">{error}</div></PageContainer>;
  if (!payment) return <PageContainer title="Payment Details"><div className="p-6 text-muted-foreground">Loading payment...</div></PageContainer>;

  const amount = Number(payment.amount || 0) / 100;
  const customer = payment.customer;

  return (
    <PageContainer
      title="Payment Details"
      description={`${amount < 0 ? "Refund" : "Payment"}${payment.invoiceNumber ? ` on ${payment.invoiceNumber}` : ""}${payment.referenceNumber ? ` · Ref. ${payment.referenceNumber}` : ""}`}
      action={
        <>
          <Button variant="outline" asChild className="print:hidden">
            <Link href="/payments"><ArrowLeft className="mr-2 h-4 w-4" />Back to Payments</Link>
          </Button>
          <PrintButton label="Print Receipt" />
        </>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-card rounded-lg border border-border shadow-sm overflow-hidden">
            <div className="bg-muted/30 px-6 py-4 border-b border-border flex justify-between items-center">
              <span className="font-medium">Transaction Details</span>
              <PaymentStatusBadge status={payment.status || "COMPLETED"} />
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div><span className="text-sm text-muted-foreground block mb-1">Amount Paid</span><span className="text-3xl font-bold">₹{amount.toFixed(2)}</span></div>
              <div><span className="text-sm text-muted-foreground block mb-1">Payment Method</span><PaymentMethodBadge method={payment.method || payment.paymentMethod} /></div>
              <div><span className="text-sm text-muted-foreground block mb-1">Date Recorded</span><span className="font-medium">{(payment.paymentDate || payment.createdAt) ? new Date(payment.paymentDate || payment.createdAt).toLocaleString() : "—"}</span></div>
              <div><span className="text-sm text-muted-foreground block mb-1">Reference Number</span><span className="font-medium">{payment.reference || payment.referenceNumber || "—"}</span></div>
            </div>
          </div>
          <div className="bg-card rounded-lg border border-border shadow-sm p-6">
            <h3 className="font-medium mb-4">Internal Notes</h3>
            <p className="text-muted-foreground">{payment.notes || "No notes provided for this transaction."}</p>
            <div className="mt-4 pt-4 border-t border-border text-sm text-muted-foreground">Recorded by: <span className="font-medium text-foreground">{payment.recordedByName || (payment.recordedBy || payment.createdBy ? "Staff" : "System")}</span></div>
          </div>
        </div>
        <div className="space-y-6">
          <div className="bg-card rounded-lg border border-border shadow-sm p-6">
            <h3 className="font-medium mb-4 flex items-center"><FileText className="mr-2 h-4 w-4" />Associated Invoice</h3>
            <div className="p-4 bg-muted/50 rounded border border-border">
              <span className="text-sm text-muted-foreground block mb-1">Invoice</span>
              <span className="font-medium text-lg">{payment.invoiceNumber || payment.invoiceId || "—"}</span>
              {payment.invoiceId && <Button variant="link" className="px-0 mt-2 h-auto" asChild><RecordLink href={`/invoices/${payment.invoiceId}`}>View Invoice →</RecordLink></Button>}
            </div>
          </div>
          <div className="bg-card rounded-lg border border-border shadow-sm p-6">
            <h3 className="font-medium mb-4">Customer Info</h3>
            {customer ? (
              <div>
                <span className="font-semibold block">{customer.fullName || customer.name}</span>
                <span className="text-sm text-muted-foreground block mt-1">{customer.phone}</span>
                <span className="text-sm text-muted-foreground block">{customer.email}</span>
                <Button variant="outline" className="w-full mt-4" asChild><RecordLink href={`/customers/${customer.id}`}>View Customer Profile</RecordLink></Button>
              </div>
            ) : <span className="text-muted-foreground">Walk-in / Unknown Customer</span>}
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
