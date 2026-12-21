"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2, Search, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { PrescriptionPickerDialog, type PrescriptionPick } from "@/components/orders/PrescriptionPickerDialog";
import { LabJobService } from "@/services/lab-job.service";
import { OrderService } from "@/services/order.service";
import { powerSnapshotLines } from "@/lib/prescriptions/power";
import type { ApiInvoice, ApiInvoiceLine } from "@/types/order";

/**
 * Manual lab job: for an order whose lens line did not get a job at checkout
 * (older invoices, or a line sold as a plain product). Lens lines sold on the
 * POS create their job automatically.
 */
export default function CreateLabJobPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialInvoiceId = searchParams.get("invoiceId") || null;

  const [isLoading, setIsLoading] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  // Searched once typing stops, not on every key.
  const debouncedInvoiceSearch = useDebounce(invoiceSearch, 300);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(initialInvoiceId);
  const [invoice, setInvoice] = useState<ApiInvoice | null>(null);
  const [selectedLineKey, setSelectedLineKey] = useState<string | null>(null);
  const [rxPick, setRxPick] = useState<PrescriptionPick | null>(null);
  const [rxOpen, setRxOpen] = useState(false);
  const [jobTitle, setJobTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [vendorId, setVendorId] = useState("");

  const { data: vendorsResponse } = useFetch<{ success: boolean; data: any[] }>("/vendors");
  const vendors = vendorsResponse?.data || [];

  const { data: invoicesResponse } = useFetch<{ success: boolean; data: ApiInvoice[] }>(
    `/invoices?search=${encodeURIComponent(debouncedInvoiceSearch)}&limit=8`,
    { enabled: debouncedInvoiceSearch.trim().length >= 2 && !selectedInvoiceId }
  );
  const invoices = invoicesResponse?.data || [];

  // Load the chosen invoice (its lines, customer and delivery date).
  useEffect(() => {
    if (!selectedInvoiceId) { return; }
    let alive = true;
    OrderService.getOrderById(selectedInvoiceId)
      .then((inv) => {
        if (!alive) return;
        setInvoice(inv);
        setInvoiceSearch(inv.invoiceNumber || `#${inv.id}`);
        setExpectedDate((prev) => prev || (inv.deliveryDate ? inv.deliveryDate.slice(0, 10) : ""));
        setJobTitle((prev) => prev || `Lab Job - ${inv.invoiceNumber || inv.id}`);
      })
      .catch(() => { if (alive) toast.error("Could not load that invoice"); });
    return () => { alive = false; };
  }, [selectedInvoiceId]);

  const lines: ApiInvoiceLine[] = invoice?.lines || [];
  const lineKey = (line: ApiInvoiceLine, idx: number) => `${line.productId || "item"}-${idx}`;
  const selectedLine = lines.find((l, i) => lineKey(l, i) === selectedLineKey) || null;

  const chooseLine = (line: ApiInvoiceLine, idx: number) => {
    setSelectedLineKey(lineKey(line, idx));
    setJobTitle(`Lab Job - ${line.productName || `Item ${idx + 1}`}`);
    // Carry over the Rx attached at sale, so staff only change it if needed.
    if (line.prescriptionId && line.rxPower) {
      setRxPick({ prescriptionId: String(line.prescriptionId), eyes: line.rxEyes?.length ? line.rxEyes : ["R", "L"], power: line.rxPower });
    } else {
      setRxPick(null);
    }
  };

  const resetInvoice = () => {
    setSelectedInvoiceId(null); setInvoice(null); setSelectedLineKey(null); setRxPick(null); setJobTitle(""); setExpectedDate("");
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) { toast.error("Please select an invoice first."); return; }
    setIsLoading(true);
    try {
      await LabJobService.createLabJob({
        jobTitle,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        customerId: invoice.customerId,
        customerName: invoice.customerName,
        productId: selectedLine?.productId,
        productName: selectedLine?.productName,
        quantity: selectedLine?.quantity ?? 1,
        prescriptionId: rxPick?.prescriptionId,
        prescriptionNumber: rxPick?.power.prescriptionNumber ?? undefined,
        rxEyes: rxPick?.eyes,
        rxPower: rxPick?.power,
        vendorId: vendorId || undefined,
        notes: notes || undefined,
        expectedDate: expectedDate || undefined,
      });
      toast.success("Lab Job created successfully");
      router.push("/lab-jobs");
      router.refresh();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Failed to create lab job");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <PageContainer
      title="Create Lab Job"
      description="Create a lab tracking job for an invoice line that has none."
      action={
        <Button variant="outline" asChild>
          <Link href="/lab-jobs"><ArrowLeft className="mr-2 h-4 w-4" /> Back to Lab Jobs</Link>
        </Button>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-6">
          {/* Step 1 */}
          <SectionCard>
            <div className="space-y-4">
              <h2 className="text-base font-semibold">Step 1 — Link to Invoice</h2>
              <div className="space-y-2">
                <Label htmlFor="invoice-search">Search Invoice</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="invoice-search"
                    className="pl-9"
                    placeholder="Invoice number, customer name or mobile…"
                    value={invoiceSearch}
                    onChange={(e) => { setInvoiceSearch(e.target.value); if (selectedInvoiceId) resetInvoice(); }}
                  />
                </div>
                {invoices.length > 0 && !selectedInvoiceId && (
                  <div className="border border-border rounded-lg divide-y divide-border shadow-sm overflow-hidden" data-testid="invoice-results">
                    {invoices.map((inv) => (
                      <button key={inv.id} type="button" onClick={() => setSelectedInvoiceId(String(inv.id))} className="w-full text-left px-4 py-2.5 hover:bg-accent transition-colors">
                        <span className="font-mono text-sm font-medium">{inv.invoiceNumber || `#${inv.id}`}</span>
                        <span className="text-sm text-muted-foreground ml-2">— {inv.customerName || "Walk-in Customer"}</span>
                        <span className="text-xs text-muted-foreground ml-2">{new Date(inv.createdAt).toLocaleDateString("en-IN")}</span>
                      </button>
                    ))}
                  </div>
                )}
                {invoice && (
                  <p className="text-xs text-green-600 font-medium" data-testid="invoice-selected">
                    ✓ {invoice.invoiceNumber} · {invoice.customerName || "Walk-in Customer"}
                    {(invoice.labJobIds?.length ?? 0) > 0 && <span className="text-amber-600 ml-2">Already has {invoice.labJobIds!.length} lab job(s)</span>}
                  </p>
                )}
              </div>
              {lines.length > 0 && (
                <div className="space-y-2">
                  <Label>Select the line this job is for</Label>
                  <div className="space-y-1">
                    {lines.map((line, idx) => {
                      const key = lineKey(line, idx);
                      return (
                        <label key={key} className="flex items-center gap-3 rounded-md border border-border px-3 py-2 cursor-pointer hover:bg-accent transition-colors">
                          <input type="radio" name="invoiceItem" value={key} checked={selectedLineKey === key} onChange={() => chooseLine(line, idx)} className="accent-primary" />
                          <span className="text-sm font-medium">{line.productName || `Item #${idx + 1}`}</span>
                          <span className="text-xs text-muted-foreground">× {line.quantity}</span>
                          {line.prescriptionNumber && <span className="text-xs bg-primary/10 text-primary rounded px-1.5 py-0.5">Rx {line.prescriptionNumber}</span>}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </SectionCard>

          {/* Step 2 */}
          <SectionCard>
            <div className="space-y-4">
              <h2 className="text-base font-semibold">Step 2 — Prescription <span className="text-muted-foreground font-normal text-sm">(optional)</span></h2>
              {rxPick ? (
                <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2" data-testid="rx-selected">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Stethoscope className="h-4 w-4 text-primary" />
                    Rx {rxPick.power.prescriptionNumber || rxPick.prescriptionId} · {rxPick.eyes.join(" + ")}
                    {rxPick.power.patientName && <span className="text-xs text-muted-foreground">({rxPick.power.patientName})</span>}
                  </div>
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    {powerSnapshotLines(rxPick.power).map((t) => <div key={t}>{t}</div>)}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => setRxOpen(true)}>Change</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setRxPick(null)}>Remove</Button>
                  </div>
                </div>
              ) : (
                <Button type="button" variant="outline" onClick={() => setRxOpen(true)} disabled={!invoice} data-testid="rx-pick-open">
                  <Stethoscope className="mr-2 h-4 w-4" /> Select prescription
                </Button>
              )}
              {!invoice && <p className="text-xs text-muted-foreground">Select an invoice first; the customer&apos;s saved prescriptions are listed from it.</p>}
            </div>
          </SectionCard>
        </div>

        {/* Step 3 */}
        <div className="lg:col-span-7">
          <SectionCard>
            <form onSubmit={onSubmit} className="space-y-4">
              <h2 className="text-base font-semibold">Step 3 — Job Details</h2>
              <div className="space-y-2">
                <Label htmlFor="jobTitle">Job Title *</Label>
                <Input id="jobTitle" required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="e.g. Progressive Lens for John Doe" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="vendorId">Vendor / Lab</Label>
                  <Select value={vendorId || "__none__"} onValueChange={(val) => setVendorId(!val || val === "__none__" ? "" : val)}>
                    <SelectTrigger id="vendorId" className="w-full h-10"><SelectValue placeholder="In-house" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— In-house —</SelectItem>
                      {vendors.map((v: any) => <SelectItem key={v.id} value={String(v.id)}>{v.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="expectedDate">Delivery / Expected Date</Label>
                  <Input id="expectedDate" type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="notes">Lab Notes</Label>
                <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any special instructions for the lab?" />
              </div>
              <div className="flex justify-end space-x-2 pt-4 border-t">
                <Button variant="outline" type="button" onClick={() => router.back()}>Cancel</Button>
                <Button type="submit" disabled={isLoading || !invoice}>
                  {isLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Create Lab Job
                </Button>
              </div>
            </form>
          </SectionCard>
        </div>
      </div>

      <PrescriptionPickerDialog
        open={rxOpen}
        onOpenChange={setRxOpen}
        customerId={invoice?.customerId}
        customerName={invoice?.customerName}
        productName={selectedLine?.productName}
        current={rxPick ? { prescriptionId: rxPick.prescriptionId, eyes: rxPick.eyes } : null}
        onPick={(pick) => { setRxPick(pick); setRxOpen(false); }}
      />
    </PageContainer>
  );
}
