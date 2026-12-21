"use client";

import { useEffect } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { PaymentTable } from "@/components/payments/PaymentTable";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Clock } from "lucide-react";
import { PaymentService, ApiPayment } from "@/services/payment.service";
import { toast } from "sonner";
import { useInstantLoad } from "@/hooks/useApi";
import { TableSkeleton } from "@/components/shared/Skeletons";

export default function PaymentListPage() {
  // Shows last time's list at once while the current one loads (lib/browser-store).
  const { data: response, isLoading: loading, error } = useInstantLoad("payments", () => PaymentService.getPayments());
  const payments: ApiPayment[] = response?.data || [];

  useEffect(() => {
    if (!error) return;
    console.error("Failed to load payments:", error);
    toast.error("Failed to load payment records.");
  }, [error]);

  return (
    <PageContainer title="Payments" description="Manage incoming payments and transaction history.">
      <ProductHeader 
        title="Payment Records" 
        action={{ label: "Record Payment", href: "/invoices?paymentStatus=UNPAID" }}
      >
        <Button variant="outline" asChild className="mr-2">
          <Link href="/payments/pending">
            <Clock className="mr-2 h-4 w-4 text-orange-500" />
            Pending Dues
          </Link>
        </Button>
      </ProductHeader>
      
      {loading ? (
        <TableSkeleton rows={8} cols={6} />
      ) : (
        <PaymentTable data={payments as any} />
      )}
    </PageContainer>
  );
}
