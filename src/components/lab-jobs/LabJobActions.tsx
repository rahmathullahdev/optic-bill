"use client";

import { useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { Eye, FileText, MessageCircle, Ruler, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrescriptionPickerDialog, type PrescriptionPick } from "@/components/orders/PrescriptionPickerDialog";
import { WearingDialog } from "@/components/lab-jobs/WearingDialog";
import type { Wearing } from "@/lib/prescriptions/wearing";
import { LabJobService, type ApiLabJob } from "@/services/lab-job.service";
import { orderReadyMessage, whatsappLink } from "@/lib/whatsapp";

interface LabJobActionsProps {
  job: ApiLabJob;
  shopName?: string | null;
  shopPhone?: string | null;
  /** Hide the "view order" link when already on the order page. */
  hideViewOrder?: boolean;
  onChanged?: () => void;
}

/**
 * Row actions for a lab job, matching the reference ERP's pending-order icons
 * that matter for the workshop: print the order form, tell the customer on
 * WhatsApp that it is ready, change the prescription, open the order.
 */
export function LabJobActions({ job, shopName, shopPhone, hideViewOrder, onChanged }: LabJobActionsProps) {
  const [rxOpen, setRxOpen] = useState(false);
  const [wearingOpen, setWearingOpen] = useState(false);
  const phone = job.customerPhone || job.invoice?.customer?.phone;
  const customerName = job.customerName || job.invoice?.customer?.name;
  const invoiceNumber = job.invoiceNumber || job.invoice?.invoiceNumber;
  const waHref = whatsappLink(phone, orderReadyMessage({ customerName, invoiceNumber, shopName, shopPhone, balanceDue: job.invoice?.balanceAmount }));
  const delivered = job.status === "DELIVERED";
  const cancelled = job.status === "CANCELLED";

  const handleWhatsApp = () => {
    // The link opens in a new tab; we only count that a reminder went out.
    LabJobService.recordReminder(job.id).then(() => onChanged?.()).catch(() => {});
  };

  const handlePick = async (pick: PrescriptionPick | null) => {
    if (!pick) { setRxOpen(false); return; }
    try {
      await LabJobService.changePrescription(job.id, { prescriptionId: pick.prescriptionId, eyes: pick.eyes });
      toast.success(`Prescription updated to ${pick.power.prescriptionNumber || "the selected Rx"}`);
      setRxOpen(false);
      onChanged?.();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Failed to update prescription");
    }
  };

  const saveWearing = async (wearing: Wearing | null) => {
    try {
      await LabJobService.saveWearing(job.id, wearing);
      toast.success(wearing ? "Fitting measurements saved" : "Fitting measurements removed");
      setWearingOpen(false);
      onChanged?.();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not save the measurements");
    }
  };

  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className="flex items-center justify-end gap-1" onClick={stop}>
      {job.invoiceId && (
        <Button variant="ghost" size="icon" className="h-8 w-8" asChild title="Print order form (lab sheet)">
          <RecordLink href={`/orders/${job.invoiceId}/order-form?print=1`} target="_blank" data-testid="job-print-form"><FileText className="h-4 w-4" /></RecordLink>
        </Button>
      )}
      {cancelled ? null : waHref ? (
        <Button variant="ghost" size="icon" className="h-8 w-8 text-green-600" asChild title={`WhatsApp "order ready" to ${phone}${job.reminderCount ? ` (sent ${job.reminderCount}×)` : ""}`}>
          <a href={waHref} target="_blank" rel="noopener noreferrer" onClick={handleWhatsApp} data-testid="job-whatsapp"><MessageCircle className="h-4 w-4" /></a>
        </Button>
      ) : (
        <Button variant="ghost" size="icon" className="h-8 w-8" disabled title="No customer mobile number"><MessageCircle className="h-4 w-4" /></Button>
      )}
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setRxOpen(true)} disabled={delivered || cancelled} title={delivered ? "Delivered jobs cannot change prescription" : cancelled ? "The bill was cancelled" : "Change prescription"} data-testid="job-change-rx">
        <Stethoscope className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon" className={`h-8 w-8 ${job.wearing ? "text-primary" : ""}`} onClick={() => setWearingOpen(true)} disabled={delivered || cancelled} title={delivered ? "Already delivered" : cancelled ? "The bill was cancelled" : "Frame fitting measurements"} data-testid="job-wearing">
        <Ruler className="h-4 w-4" />
      </Button>
      {wearingOpen && <WearingDialog productName={job.productName} value={job.wearing} onClose={() => setWearingOpen(false)} onSave={saveWearing} />}
      {!hideViewOrder && job.invoiceId && (
        <Button variant="ghost" size="icon" className="h-8 w-8" asChild title="View order">
          <RecordLink href={`/orders/${job.invoiceId}`}><Eye className="h-4 w-4" /></RecordLink>
        </Button>
      )}
      <PrescriptionPickerDialog
        open={rxOpen}
        onOpenChange={setRxOpen}
        customerId={job.customerId}
        customerName={customerName}
        productName={job.productName}
        current={{ prescriptionId: job.prescriptionId, eyes: job.rxEyes }}
        onPick={handlePick}
      />
    </div>
  );
}
