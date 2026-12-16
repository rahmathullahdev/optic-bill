"use client";

import { SettingsSection } from "@/components/settings/SettingsSection";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BarcodeLabelSettings, CUSTOMER_REQUIRED_FIELDS, DEFAULT_BARCODE_LABEL, NUMBER_SERIES } from "@/lib/settings/shop";
import type { ApiSettings } from "@/services/settings.service";

const PAPER = { A4: "A4 sheet", ROLL: "Label roll, one per label" } as const;
const PRICE = { MRP: "MRP", SELLING: "Selling price", NONE: "No price" } as const;

/** Sales defaults, number prefixes, customer form rules and print options. */
export function SalesPrintSettings({ settings, onChange, onSave }: { settings: ApiSettings; onChange: (patch: Partial<ApiSettings>) => void; onSave: () => void }) {
  const label = { ...DEFAULT_BARCODE_LABEL, ...(settings.barcodeLabel || {}) };
  const setLabel = (patch: Partial<BarcodeLabelSettings>) => onChange({ barcodeLabel: { ...label, ...patch } });
  const required = settings.customerRequiredFields || [];

  return (
    <>
      <SettingsSection title="New Invoice defaults" description="Filled in on every new bill. Staff can change them per bill." onSave={onSave}>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="delivery-days">Delivery date, days from today</Label>
            <Input id="delivery-days" type="number" min={0} max={90} placeholder="Leave empty" value={settings.defaultDeliveryDays ?? ""} onChange={(e) => onChange({ defaultDeliveryDays: e.target.value === "" ? null : Math.min(90, Math.max(0, Math.round(Number(e.target.value)))) })} />
          </div>
          <label className="flex items-center gap-2 text-sm md:pt-7">
            <input id="round-default" type="checkbox" className="h-4 w-4" checked={!!settings.roundToRupeeDefault} onChange={(e) => onChange({ roundToRupeeDefault: e.target.checked })} />
            Round the bill to the nearest rupee
          </label>
          <label className="flex items-start gap-2 text-sm md:col-span-2">
            <input id="order-stage" type="checkbox" className="mt-0.5 h-4 w-4" checked={!!settings.orderStage} onChange={(e) => onChange({ orderStage: e.target.checked })} />
            <span>Book an order first, bill later<span className="block text-muted-foreground">An order gets an order number when booked, and its bill number when the goods are handed over. It counts as a sale only from then. Direct bills stay possible.</span></span>
          </label>
        </div>
      </SettingsSection>

      <SettingsSection title="Number prefixes" description="The letters before each document number. The running number continues, and old documents keep theirs." onSave={onSave}>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {NUMBER_SERIES.map((s) => (
            <div key={s.key} className="space-y-2">
              <Label htmlFor={`prefix-${s.key}`}>{s.label}</Label>
              <Input id={`prefix-${s.key}`} maxLength={10} className="uppercase" placeholder={s.prefix} value={settings.numberPrefixes?.[s.key] || ""} onChange={(e) => onChange({ numberPrefixes: { ...(settings.numberPrefixes || {}), [s.key]: e.target.value.toUpperCase() } })} />
            </div>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection title="Customer form" description="Name and mobile are always needed. Tick what else must be filled on the full customer form. Quick entry at billing is not affected." onSave={onSave}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {CUSTOMER_REQUIRED_FIELDS.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4" checked={required.includes(f.key)} onChange={(e) => onChange({ customerRequiredFields: e.target.checked ? [...required, f.key] : required.filter((k) => k !== f.key) })} />
              {f.label}
            </label>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection title="Text on prints" description="Printed at the foot of the page." onSave={onSave}>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="invoice-terms">Invoice and receipt terms</Label>
            <Textarea id="invoice-terms" maxLength={1000} rows={4} placeholder="Leave empty for the standard text" value={settings.invoiceTerms || ""} onChange={(e) => onChange({ invoiceTerms: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rx-note">Prescription note</Label>
            <Textarea id="rx-note" maxLength={500} rows={4} placeholder="For example: next eye test in 12 months" value={settings.prescriptionNote || ""} onChange={(e) => onChange({ prescriptionNote: e.target.value })} />
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Barcode labels" description="Size and contents of the stickers printed from the Barcode page." onSave={onSave}>
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="label-paper">Paper</Label>
            <Select value={label.paper} onValueChange={(v) => setLabel({ paper: v === "ROLL" ? "ROLL" : "A4" })}>
              <SelectTrigger id="label-paper" className="w-full"><SelectValue>{PAPER[label.paper]}</SelectValue></SelectTrigger>
              <SelectContent>{Object.entries(PAPER).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-2"><Label htmlFor="label-width">Width, mm</Label><Input id="label-width" type="number" min={15} max={100} value={label.widthMm || ""} onChange={(e) => setLabel({ widthMm: Number(e.target.value) })} /></div>
          <div className="space-y-2"><Label htmlFor="label-height">Height, mm</Label><Input id="label-height" type="number" min={10} max={100} value={label.heightMm || ""} onChange={(e) => setLabel({ heightMm: Number(e.target.value) })} /></div>
          <div className="space-y-2">
            <Label htmlFor="label-price">Price shown</Label>
            <Select value={label.price} onValueChange={(v) => setLabel({ price: (v as BarcodeLabelSettings["price"]) || "MRP" })}>
              <SelectTrigger id="label-price" className="w-full"><SelectValue>{PRICE[label.price]}</SelectValue></SelectTrigger>
              <SelectContent>{Object.entries(PRICE).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={label.showShop} onChange={(e) => setLabel({ showShop: e.target.checked })} />Shop name</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={label.showName} onChange={(e) => setLabel({ showName: e.target.checked })} />Product name</label>
        </div>
      </SettingsSection>
    </>
  );
}
