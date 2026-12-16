"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PrescriptionService } from "@/services/prescription.service";
import { Prescription } from "@/types/prescription";
import { powerSnapshot, powerSnapshotLines, primaryTest, powerSummary, type RxEye, type RxPowerSnapshot } from "@/lib/prescriptions/power";

export interface PrescriptionPick {
  prescriptionId: string;
  eyes: RxEye[];
  power: RxPowerSnapshot;
}

interface PrescriptionPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Customer whose prescriptions are listed; without one the dialog only offers to add a customer first. */
  customerId?: string | null;
  customerName?: string | null;
  productName?: string;
  /** Current choice on the line, if any, so reopening shows it ticked. */
  current?: { prescriptionId?: string; eyes?: RxEye[] } | null;
  onPick: (pick: PrescriptionPick | null) => void;
}

/**
 * Lets the cashier attach one of the customer's saved prescriptions to a lens
 * line and say which eye(s) the lens is for. Mirrors the "Select Prescription"
 * popup on the reference ERP's lens row.
 */
export function PrescriptionPickerDialog({ open, onOpenChange, customerId, customerName, productName, current, onPick }: PrescriptionPickerDialogProps) {
  const [loading, setLoading] = useState(false);
  const [list, setList] = useState<Prescription[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [eyes, setEyes] = useState<RxEye[]>(["R", "L"]);

  const currentId = current?.prescriptionId;
  const currentEyes = current?.eyes;
  useEffect(() => {
    if (!open) return;
    let alive = true;
    // Deferred so the reset does not run synchronously inside the effect.
    Promise.resolve().then(() => {
      if (!alive) return;
      setSelectedId(currentId || "");
      setEyes(currentEyes?.length ? currentEyes : ["R", "L"]);
      if (!customerId) { setList([]); return; }
      setLoading(true);
      PrescriptionService.getPrescriptions({ customerId, limit: 50 })
        .then((res) => { if (alive) setList(res.data || []); })
        .catch(() => { if (alive) setList([]); })
        .finally(() => { if (alive) setLoading(false); });
    });
    return () => { alive = false; };
  }, [open, customerId, currentId, currentEyes]);

  const toggleEye = (eye: RxEye) =>
    setEyes((prev) => (prev.includes(eye) ? prev.filter((e) => e !== eye) : [...prev, eye].sort((a, b) => (a === "R" ? -1 : b === "R" ? 1 : 0))));

  const selected = list.find((rx) => String(rx.id) === selectedId);
  const canSave = !!selected && eyes.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="rx-picker">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Stethoscope className="h-5 w-5" /> Select prescription</DialogTitle>
          <DialogDescription>
            {productName ? <>Power for <span className="font-medium text-foreground">{productName}</span>. </> : null}
            {customerName ? <>Prescriptions on file for {customerName}.</> : "Pick the customer on the bill first."}
          </DialogDescription>
        </DialogHeader>

        {!customerId ? (
          <p className="text-sm text-muted-foreground">Enter the customer&apos;s mobile number in Customer Information, then come back to choose their prescription.</p>
        ) : loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-6 justify-center"><Loader2 className="h-4 w-4 animate-spin" /> Loading prescriptions…</div>
        ) : list.length === 0 ? (
          <div className="text-sm text-muted-foreground space-y-2">
            <p>No prescription saved for this customer yet.</p>
            <Button asChild variant="outline" size="sm">
              <Link href={`/prescriptions/new?customerId=${encodeURIComponent(customerId)}`} target="_blank">Record a prescription</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="max-h-72 overflow-y-auto rounded-md border divide-y">
              {list.map((rx) => {
                const test = primaryTest(rx.tests);
                const id = String(rx.id);
                const active = id === selectedId;
                return (
                  <label
                    key={id}
                    htmlFor={`rx-pick-${id}`}
                    className={`flex gap-3 p-3 text-sm cursor-pointer ${active ? "bg-primary/5" : "hover:bg-muted/40"}`}
                    data-testid="rx-pick-row"
                  >
                    <input
                      id={`rx-pick-${id}`}
                      type="radio"
                      name="rx-pick"
                      className="mt-1 h-4 w-4"
                      checked={active}
                      onChange={() => setSelectedId(id)}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="font-medium">{rx.prescriptionNumber || `Rx #${id}`}</span>
                        <span className="text-muted-foreground">{rx.isForFamilyMember && rx.patientName ? rx.patientName : "Self"}</span>
                        <span className="text-muted-foreground">· {rx.prescriptionType === "CONTACT_LENS" ? "Contact lens" : "Eyewear"}</span>
                        {rx.prescriptionDate && <span className="text-muted-foreground">· {new Date(rx.prescriptionDate).toLocaleDateString("en-IN")}</span>}
                        {rx.doctorName && <span className="text-muted-foreground">· Dr {rx.doctorName}</span>}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 font-mono">
                        R {powerSummary(test?.rightEyeDv)}{test?.rightEyeAdd ? ` Add ${test.rightEyeAdd}` : ""} &nbsp;|&nbsp; L {powerSummary(test?.leftEyeDv)}{test?.leftEyeAdd ? ` Add ${test.leftEyeAdd}` : ""}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm">
              <span className="text-muted-foreground">Lens for:</span>
              {(["R", "L"] as RxEye[]).map((eye) => (
                <label key={eye} htmlFor={`rx-eye-${eye}`} className="flex items-center gap-1.5 cursor-pointer">
                  <input id={`rx-eye-${eye}`} type="checkbox" className="h-4 w-4" checked={eyes.includes(eye)} onChange={() => toggleEye(eye)} />
                  {eye === "R" ? "Right eye" : "Left eye"}
                </label>
              ))}
            </div>

            {selected && (
              <div className="rounded-md bg-muted/40 p-3 text-xs space-y-0.5" data-testid="rx-pick-preview">
                {powerSnapshotLines(powerSnapshot(selected, eyes)).map((t) => <div key={t}>{t}</div>)}
                {eyes.length === 0 && <div className="text-destructive">Tick at least one eye.</div>}
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          {current?.prescriptionId && (
            <Button type="button" variant="ghost" onClick={() => { onPick(null); onOpenChange(false); }} data-testid="rx-pick-clear">
              Remove prescription
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            type="button"
            disabled={!canSave}
            data-testid="rx-pick-save"
            onClick={() => {
              if (!selected) return;
              onPick({ prescriptionId: String(selected.id), eyes, power: powerSnapshot(selected, eyes) });
              onOpenChange(false);
            }}
          >
            Use this prescription
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
