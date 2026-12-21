"use client";

import { useServed, type Served } from "@/lib/served";

import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductHeader } from "@/components/products/ProductHeader";
import { PrescriptionForm } from "@/components/prescriptions/PrescriptionForm";
import { Button } from "@/components/ui/button";
import { RecordLink } from "@/components/shared/RecordLink";
import { PrescriptionService } from "@/services/prescription.service";
import { Prescription } from "@/types/prescription";
import { toast } from "sonner";

export type PrescriptionResponse = { success: boolean; data: Prescription };

/** The prescription arrives with the page (page.tsx); the browser loads it only when that cannot stand (lib/served). */
export function EditPrescriptionView({ id, served }: { id: string; served: Served<PrescriptionResponse> | null }) {
  const { data: first, fresh } = useServed(served);
  const resolvedParams = { id };
  const hasValidId = !!(resolvedParams.id && resolvedParams.id !== "undefined");
  const [prescription, setPrescription] = useState<Prescription | null>(first?.data ?? null);
  const [loading, setLoading] = useState(hasValidId && !first);

  useEffect(() => {
    if (!resolvedParams.id || resolvedParams.id === "undefined" || fresh) {
      return;
    }

    async function loadData() {
      try {
        const data = await PrescriptionService.getPrescriptionById(resolvedParams.id);
        setPrescription(data);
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
    <PageContainer title="Edit Prescription" description={prescription.prescriptionNumber ? `Modifying ${prescription.prescriptionNumber}` : undefined}>
      <ProductHeader title="Edit Prescription">
        <Button variant="outline" asChild>
          <RecordLink href={`/prescriptions/${prescription.id}`}>Back to Details</RecordLink>
        </Button>
      </ProductHeader>
      
      <PrescriptionForm initialData={prescription} />
    </PageContainer>
  );
}
