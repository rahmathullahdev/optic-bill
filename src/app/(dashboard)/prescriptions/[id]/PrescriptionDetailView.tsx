"use client";

import { useServed, type Served } from "@/lib/served";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { PrescriptionHeader } from "@/components/prescriptions/PrescriptionHeader";
import { CustomerPrescriptionCard } from "@/components/prescriptions/CustomerPrescriptionCard";
import { PrescriptionHistoryTimeline } from "@/components/prescriptions/PrescriptionHistoryTimeline";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft } from "lucide-react";
import { PrescriptionService } from "@/services/prescription.service";
import { Prescription } from "@/types/prescription";
import { toast } from "sonner";
import { CustomerService } from "@/services/customer.service";
import { Customer } from "@/types/customer";

export type PrescriptionDetailBundle = { prescription: Prescription; customer: Customer | null; history: Prescription[] };

/** The prescription, patient and history arrive with the page (page.tsx); the browser loads them only when that cannot stand (lib/served). */
export function PrescriptionDetailView({ id, served }: { id: string; served: Served<PrescriptionDetailBundle> | null }) {
  const { data: first, fresh } = useServed(served);
  const resolvedParams = { id };
  const hasValidId = !!(resolvedParams.id && resolvedParams.id !== "undefined");
  const [prescription, setPrescription] = useState<Prescription | null>(first?.prescription ?? null);
  const [customer, setCustomer] = useState<Customer | null>(first?.customer ?? null);
  const [customerHistory, setCustomerHistory] = useState<Prescription[]>(first?.history ?? []);
  const [loading, setLoading] = useState(hasValidId && !first);

  useEffect(() => {
    if (!resolvedParams.id || resolvedParams.id === "undefined" || fresh) {
      return;
    }

    async function loadData() {
      try {
        const data = await PrescriptionService.getPrescriptionById(resolvedParams.id);
        setPrescription(data);
        
        if (data && data.customerId) {
          const cust = await CustomerService.getCustomerById(data.customerId);
          setCustomer(cust);
          
          const history = await PrescriptionService.getPrescriptionsByCustomerId(data.customerId);
          setCustomerHistory(history);
        }
      } catch (error) {
        console.error(error);
        toast.error("Failed to load prescription data");
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [resolvedParams.id, fresh]);

  if (loading) {
    return <PageContainer title="Loading..."><div className="p-8">Loading...</div></PageContainer>;
  }

  if (!prescription) {
    return <PageContainer title="Not Found"><div className="p-8">Prescription not found.</div></PageContainer>;
  }

  return (
    <PageContainer title="Prescription Details" description={prescription.prescriptionNumber ? `Viewing ${prescription.prescriptionNumber}` : undefined}>
      <div className="mb-6">
        <Button variant="ghost" asChild className="-ml-4 text-muted-foreground hover:text-foreground">
          <Link href="/prescriptions">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Prescriptions
          </Link>
        </Button>
      </div>

      <PrescriptionHeader prescription={prescription} />

      <Tabs defaultValue="overview" className="space-y-6">
        <TabsList className="w-full justify-start overflow-x-auto [scrollbar-width:none]">
          <TabsTrigger value="overview" className="flex-none">Overview</TabsTrigger>
          <TabsTrigger value="patient" className="flex-none">Patient Details</TabsTrigger>
          <TabsTrigger value="history" className="flex-none">Patient History</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-card rounded-lg border border-blue-200 shadow-sm overflow-hidden">
              <div className="px-6 py-3 bg-blue-50 border-b border-blue-200 flex justify-between items-center">
                <h3 className="font-semibold text-blue-900">Right Eye (OD)</h3>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-2 gap-y-6 gap-x-4">
                  <div><span className="text-sm text-muted-foreground block mb-1">Sphere (SPH)</span><span className="text-xl font-medium">{prescription.tests?.[0]?.rightEyeDv?.sph || "—"}</span></div>
                  <div><span className="text-sm text-muted-foreground block mb-1">Cylinder (CYL)</span><span className="text-xl font-medium">{prescription.tests?.[0]?.rightEyeDv?.cyl || "—"}</span></div>
                  <div><span className="text-sm text-muted-foreground block mb-1">Axis</span><span className="text-xl font-medium">{prescription.tests?.[0]?.rightEyeDv?.axis || "—"}</span></div>
                  <div><span className="text-sm text-muted-foreground block mb-1">Add Power</span><span className="text-xl font-medium">{prescription.tests?.[0]?.rightEyeAdd || "—"}</span></div>
                </div>
              </div>
            </div>

            <div className="bg-card rounded-lg border border-green-200 shadow-sm overflow-hidden">
              <div className="px-6 py-3 bg-green-50 border-b border-green-200 flex justify-between items-center">
                <h3 className="font-semibold text-green-900">Left Eye (OS)</h3>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-2 gap-y-6 gap-x-4">
                  <div><span className="text-sm text-muted-foreground block mb-1">Sphere (SPH)</span><span className="text-xl font-medium">{prescription.tests?.[0]?.leftEyeDv?.sph || "—"}</span></div>
                  <div><span className="text-sm text-muted-foreground block mb-1">Cylinder (CYL)</span><span className="text-xl font-medium">{prescription.tests?.[0]?.leftEyeDv?.cyl || "—"}</span></div>
                  <div><span className="text-sm text-muted-foreground block mb-1">Axis</span><span className="text-xl font-medium">{prescription.tests?.[0]?.leftEyeDv?.axis || "—"}</span></div>
                  <div><span className="text-sm text-muted-foreground block mb-1">Add Power</span><span className="text-xl font-medium">{prescription.tests?.[0]?.leftEyeAdd || "—"}</span></div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-card rounded-lg border border-border shadow-sm p-6">
            <h3 className="font-semibold text-foreground mb-4">Additional Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div>
                <span className="text-sm text-muted-foreground block mb-1">Pupillary Distance (PD)</span>
                <span className="text-lg font-medium">
                  {prescription.tests?.[0]?.totalPd
                    ? `${prescription.tests[0].totalPd} total`
                    : prescription.tests?.[0]?.rightEyePd || prescription.tests?.[0]?.leftEyePd
                      ? `R ${prescription.tests?.[0]?.rightEyePd || "—"} / L ${prescription.tests?.[0]?.leftEyePd || "—"}`
                      : "—"}
                </span>
              </div>
              <div>
                <span className="text-sm text-muted-foreground block mb-1">Doctor / Optometrist</span>
                <span className="text-lg font-medium">{(prescription as any).doctorName || "—"}</span>
                {(prescription as any).doctorRegistrationNumber && (
                  <span className="block text-xs text-muted-foreground">Reg. no. {(prescription as any).doctorRegistrationNumber}</span>
                )}
              </div>
              <div className="md:col-span-3">
                <span className="text-sm text-muted-foreground block mb-1">Clinical Notes</span>
                <p className="text-foreground">{prescription.notes || "No additional notes recorded."}</p>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="patient" className="space-y-6">
          {customer ? (
            <CustomerPrescriptionCard customer={customer} latestPrescription={prescription} />
          ) : (
            <div className="p-6 text-center text-muted-foreground">Patient data not found.</div>
          )}
        </TabsContent>

        <TabsContent value="history" className="space-y-6">
          <div className="bg-card rounded-lg border border-border shadow-sm p-6">
            <h3 className="font-semibold text-foreground mb-6">Patient Prescription History</h3>
            <PrescriptionHistoryTimeline prescriptions={customerHistory} />
          </div>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}

