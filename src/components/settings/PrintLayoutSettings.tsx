"use client";

import { useState } from "react";
import { toast } from "sonner";
import { PrintableReceipt } from "@/components/invoices/PrintableReceipt";
import { PrintableInvoice } from "@/components/orders/print/PrintableInvoice";
import { PrintableRx } from "@/components/prescriptions/PrintableRx";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LOGO_MAX_CHARS, printLayoutOf, rxDefaultMargin, RX_PAPERS, type PrintLayout, type RxPaperCode } from "@/lib/settings/print-layout";
import type { ApiSettings } from "@/services/settings.service";

type Page = keyof PrintLayout;
const PAGES: Record<Page, string> = { invoice: "Invoice", receipt: "Receipt", prescription: "Prescription" };
const SIZES = { SMALL: "Small text", NORMAL: "Normal text", LARGE: "Large text" } as const;
const TICKS: { [P in Page]: [keyof PrintLayout[P] & string, string][] } = {
  invoice: [["logo", "Logo"], ["address", "Customer's address"], ["sku", "Product code"], ["hsn", "HSN code"], ["gst", "GST % of each item"], ["power", "Lens power"], ["notes", "Bill note"], ["signature", "Signature line"]],
  receipt: [["logo", "Logo"], ["address", "Shop address"], ["gst", "GST amount"], ["power", "Lens power"], ["method", "How it was paid"]],
  prescription: [["logo", "Logo"], ["address", "Shop address"], ["contact", "Patient's mobile"], ["va", "Vision (VA) columns"], ["lens", "Lens advice"], ["signature", "Signature line"]],
};

const eye = (sph: string, cyl: string, axis: string, va: string) => ({ sph, cyl, axis, va });
const SAMPLE_POWER = { prescriptionNumber: "RX-0001", patientName: "Sample Customer", eyes: ["RIGHT", "LEFT"], right: eye("-1.25", "-0.50", "90", "6/6"), left: eye("-1.00", "", "", "6/6") };
const SAMPLE_LINES = [
  { product: { id: "1", name: "Sample frame", sku: "FR-001", sellingPrice: 150000 }, quantity: 1, hsnCode: "9003", gstPercent: 5 },
  { product: { id: "2", name: "Sample lens", sku: "LN-001", sellingPrice: 60000 }, quantity: 2, hsnCode: "9001", gstPercent: 5, rxPower: SAMPLE_POWER },
] as any[];
const SAMPLE_BILL = { invoiceNumber: "INV-0001", invoiceDate: "2026-04-01T06:30:00Z", status: "PARTIAL", subtotal: 270000, taxTotal: 32400, grandTotal: 302400, amountPaid: 200000, paidAmount: 200000, notes: "Sample note", payments: [{ method: "UPI" }] } as any;
const SAMPLE_CUSTOMER = { fullName: "Sample Customer", phone: "90000 00000", address: "12 Sample Street" } as any;
const SAMPLE_RX = {
  id: "sample", prescriptionNumber: "RX-0001", prescriptionDate: "2026-04-01", customerName: "Sample Customer", customerPhone: "90000 00000", patientAge: 34, patientGender: "Female", doctorName: "Sample Optometrist", lensTypes: ["Progressive"], prescriptionType: "SPECTACLE",
  tests: [{ testType: "SPECTACLE", rightEyeDv: eye("-1.25", "-0.50", "90", "6/6"), leftEyeDv: eye("-1.00", "", "", "6/6"), rightEyeAdd: "+1.00", leftEyeAdd: "+1.00", totalPd: "62" }],
} as any;

/** A size in mm typed into a box; an empty box counts as 0 so the save check can name it. */
function MmInput({ id, label, value, onChange, hint }: { id: string; label: string; value: number; onChange: (v: number) => void; hint?: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <Input id={id} type="number" inputMode="decimal" min={0} step={1} value={Number.isFinite(value) ? String(value) : ""} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} />
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** A picture small enough to keep with the settings, as a data URL. */
async function shrinkLogo(file: File): Promise<string> {
  const picture = await createImageBitmap(file);
  for (const [scaleTo, type] of [[480, "image/png"], [320, "image/png"], [320, "image/jpeg"], [200, "image/jpeg"]] as const) {
    const scale = Math.min(1, scaleTo / picture.width, scaleTo / 2 / picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const g = canvas.getContext("2d")!;
    if (type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height); }
    g.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL(type, 0.85);
    if (url.length <= LOGO_MAX_CHARS) return url;
  }
  throw new Error("too large");
}

/** The shop's logo and what the invoice, receipt and prescription show, with a sample beside it. */
export function PrintLayoutSettings({ settings, onChange, onSave }: { settings: ApiSettings; onChange: (patch: Partial<ApiSettings>) => void; onSave: () => void }) {
  const [page, setPage] = useState<Page>("invoice");
  const layout = printLayoutOf(settings);
  const values = layout[page] as unknown as Record<string, string | boolean>;
  const rx = layout.prescription;
  const set = (patch: Record<string, string | boolean | number>) => onChange({ printLayout: { ...layout, [page]: { ...layout[page], ...patch } } as PrintLayout });
  const pickLogo = async (file?: File) => {
    if (!file) return;
    try { onChange({ logo: await shrinkLogo(file) }); } catch { toast.error("This picture cannot be used. Choose a PNG or JPEG file."); }
  };

  return (
    <>
      <SettingsSection title="Logo" description="Printed at the top of your pages." onSave={onSave}>
        <div className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing to optimise */}
          {settings.logo ? <img src={settings.logo} alt="Shop logo" className="h-16 max-w-48 rounded border bg-white object-contain p-1" /> : <span className="text-sm text-muted-foreground">No logo yet</span>}
          <Input id="logo-file" type="file" aria-label="Choose a logo" accept="image/png,image/jpeg,image/webp" className="max-w-xs" onChange={(e) => { pickLogo(e.target.files?.[0]); e.target.value = ""; }} />
          {settings.logo && <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => onChange({ logo: null })}>Remove</Button>}
        </div>
      </SettingsSection>

      <SettingsSection title="Page layouts" description="Choose what each page shows. Your shop details come from Business Profile, and the terms at the foot from Sales, Forms & Printing." onSave={onSave}>
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PAGES) as Page[]).map((p) => <Button key={p} type="button" size="sm" variant={p === page ? "default" : "outline"} data-testid={`layout-${p}`} onClick={() => setPage(p)}>{PAGES[p]}</Button>)}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="layout-title">Heading</Label><Input id="layout-title" maxLength={40} placeholder="Leave empty for the standard heading" value={String(values.title)} onChange={(e) => set({ title: e.target.value })} /></div>
            {page !== "prescription" && <div className="space-y-2"><Label htmlFor="layout-thanks">Closing line</Label><Input id="layout-thanks" maxLength={120} value={String(values.thanks)} onChange={(e) => set({ thanks: e.target.value })} /></div>}
            {page === "invoice" && (
              <>
                <div className="space-y-2"><Label>Paper</Label>
                  <Select value={layout.invoice.paper} onValueChange={(v) => v && set({ paper: v })}><SelectTrigger id="layout-paper" className="w-full"><SelectValue>{layout.invoice.paper}</SelectValue></SelectTrigger><SelectContent><SelectItem value="A4">A4</SelectItem><SelectItem value="A5">A5</SelectItem></SelectContent></Select></div>
                <div className="space-y-2"><Label>Text size</Label>
                  <Select value={layout.invoice.size} onValueChange={(v) => v && set({ size: v })}><SelectTrigger id="layout-size" className="w-full"><SelectValue>{SIZES[layout.invoice.size]}</SelectValue></SelectTrigger><SelectContent>{Object.entries(SIZES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent></Select></div>
              </>
            )}
            {page === "prescription" && (
              <div className="space-y-2"><Label>Paper</Label>
                {/* Picking a paper fills in the margins that suit it; they can be changed below. */}
                <Select value={rx.paper} onValueChange={(v) => { if (!v) return; const m = rxDefaultMargin(v as RxPaperCode); set({ paper: v, marginLeft: m, marginTop: m, marginRight: m }); }}>
                  <SelectTrigger id="layout-rx-paper" className="w-full"><SelectValue>{RX_PAPERS[rx.paper].label}</SelectValue></SelectTrigger>
                  <SelectContent>{(Object.keys(RX_PAPERS) as RxPaperCode[]).map((c) => <SelectItem key={c} value={c}>{RX_PAPERS[c].label}{RX_PAPERS[c].w ? ` (${RX_PAPERS[c].w}${RX_PAPERS[c].h ? ` × ${RX_PAPERS[c].h}` : ""} mm)` : ""}</SelectItem>)}</SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">Staff can still pick another paper when printing.</p>
              </div>
            )}
          </div>
          {page === "prescription" && (
            <div className="grid gap-4 md:grid-cols-3">
              {rx.paper === "CUSTOM" && (
                <div className="space-y-2"><p className="text-sm font-medium">Custom paper</p>
                  <div className="grid grid-cols-2 gap-2">
                    <MmInput id="layout-rx-width" label="Width (mm)" value={rx.paperWidth} onChange={(v) => set({ paperWidth: v })} />
                    <MmInput id="layout-rx-height" label="Height (mm)" value={rx.paperHeight} onChange={(v) => set({ paperHeight: v })} hint="0 for roll paper" />
                  </div>
                </div>
              )}
              <div className="space-y-2"><p className="text-sm font-medium">Margins</p>
                <div className="grid grid-cols-3 gap-2">
                  <MmInput id="layout-rx-margin-left" label="Left (mm)" value={rx.marginLeft} onChange={(v) => set({ marginLeft: v })} />
                  <MmInput id="layout-rx-margin-top" label="Top (mm)" value={rx.marginTop} onChange={(v) => set({ marginTop: v })} />
                  <MmInput id="layout-rx-margin-right" label="Right (mm)" value={rx.marginRight} onChange={(v) => set({ marginRight: v })} />
                </div>
              </div>
              <div className="space-y-2"><p className="text-sm font-medium">Prescription card</p>
                <div className="grid grid-cols-2 gap-2">
                  <MmInput id="layout-rx-card-width" label="Width (mm)" value={rx.cardWidth} onChange={(v) => set({ cardWidth: v })} />
                  <MmInput id="layout-rx-card-height" label="Height (mm)" value={rx.cardHeight} onChange={(v) => set({ cardHeight: v })} />
                </div>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {(TICKS[page] as [string, string][]).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" data-testid={`tick-${key}`} checked={Boolean(values[key])} onChange={(e) => set({ [key]: e.target.checked })} />{label}</label>
            ))}
          </div>
          <div>
            <p className="mb-2 text-sm text-muted-foreground">Sample</p>
            {/* inert: the sample is only to look at. The receipt is hidden on screen by itself, so it is shown here. */}
            <div inert className="max-h-[640px] overflow-auto rounded-lg border bg-muted/40 p-4 [&_.print\:block]:block" data-testid="layout-sample">
              {page === "invoice" && <PrintableInvoice invoice={SAMPLE_BILL} customer={SAMPLE_CUSTOMER} lineItems={SAMPLE_LINES} settings={settings} />}
              {page === "receipt" && <PrintableReceipt invoice={SAMPLE_BILL} customer={SAMPLE_CUSTOMER} lineItems={SAMPLE_LINES} settings={settings} />}
              {page === "prescription" && (
                <div className="space-y-4">
                  <PrintableRx prescriptions={[SAMPLE_RX]} shop={settings} type="rx" />
                  <div data-testid="layout-sample-card"><PrintableRx prescriptions={[SAMPLE_RX]} shop={settings} type="card" /></div>
                </div>
              )}
            </div>
          </div>
        </div>
      </SettingsSection>
    </>
  );
}
