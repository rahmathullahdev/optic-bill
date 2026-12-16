"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useReactToPrint } from "react-to-print";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/PageContainer";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { PrintableOrderForm } from "@/components/lab-jobs/PrintableOrderForm";
import { OrderService } from "@/services/order.service";
import { CustomerService } from "@/services/customer.service";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import { PrescriptionService } from "@/services/prescription.service";
import type { ApiInvoice } from "@/types/order";
import type { ApiCustomer } from "@/types/customer";
import type { Prescription } from "@/types/prescription";

/**
 * /orders/:id/order-form — the printable workshop sheet for one order.
 * Opens from the Lab Jobs page, Pending Orders and the order detail page;
 * ?print=1 opens the print dialog as soon as the sheet has loaded.
 */
export default function OrderFormPage() {
  const { id } = useParams() as { id: string };
  const searchParams = useSearchParams();
  const autoPrint = searchParams.get("print") === "1";
  const printRef = useRef<HTMLDivElement>(null);

  const [invoice, setInvoice] = useState<ApiInvoice | null>(null);
  const [customer, setCustomer] = useState<ApiCustomer | null>(null);
  const [settings, setSettings] = useState<ApiSettings | null>(null);
  const [prescriptions, setPrescriptions] = useState<Record<string, Prescription>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);

  const handlePrint = useReactToPrint({ contentRef: printRef, documentTitle: `OrderForm_${invoice?.invoiceNumber || id}` });

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const inv = await OrderService.getOrderById(id);
        if (!alive) return;
        const rxIds = Array.from(new Set((inv.lines || []).map((l) => l.prescriptionId).filter(Boolean).map(String)));
        const [cust, cfg, rxList] = await Promise.all([
          inv.customerId ? CustomerService.getCustomerById(inv.customerId).catch(() => null) : Promise.resolve(null),
          SettingsService.getSettings().catch(() => null),
          Promise.all(rxIds.map((rid) => PrescriptionService.getPrescriptionById(rid).catch(() => null))),
        ]);
        if (!alive) return;
        const rxMap: Record<string, Prescription> = {};
        rxList.forEach((rx) => { if (rx) rxMap[String(rx.id)] = rx; });
        setInvoice(inv);
        setCustomer(cust);
        setSettings(cfg);
        setPrescriptions(rxMap);
      } catch {
        if (alive) setError(true);
      } finally {
        if (alive) setIsLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [id]);

  // Print once the sheet is on screen when opened with ?print=1.
  useEffect(() => {
    if (!autoPrint || isLoading || !invoice) return;
    const timer = setTimeout(() => handlePrint(), 400);
    return () => clearTimeout(timer);
  }, [autoPrint, isLoading, invoice, handlePrint]);

  return (
    <PageContainer
      title={`Order Form ${invoice?.invoiceNumber || ""}`}
      description="Workshop sheet with the prescription for each lens. No prices."
      action={
        <>
          <Button variant="outline" asChild>
            <Link href={`/orders/${id}`}><ArrowLeft className="mr-2 h-4 w-4" /> Back to Order</Link>
          </Button>
          <Button onClick={() => handlePrint()} disabled={!invoice} data-testid="order-form-print">
            <Printer className="mr-2 h-4 w-4" /> Print Order Form
          </Button>
        </>
      }
    >
      {isLoading ? (
        <div className="flex justify-center p-20"><OpticsLoader size="lg" label="Preparing order form..." /></div>
      ) : error || !invoice ? (
        <div className="bg-destructive/10 text-destructive border border-destructive/20 p-8 rounded-lg text-center">Order not found.</div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-muted/40 p-4">
          <PrintableOrderForm ref={printRef} invoice={invoice} customer={customer} settings={settings} prescriptions={prescriptions} />
        </div>
      )}
    </PageContainer>
  );
}
