"use client";

import Link from "next/link";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGstRates } from "@/hooks/useGstRates";
import { DEFAULT_PRODUCT_GST, DEFAULT_PRODUCT_HSN, PRODUCT_TYPES } from "@/lib/products/product-type";
import type { ApiSettings } from "@/services/settings.service";

/** GST and HSN filled in on a new product of each type (saved products keep theirs), and who may change GST while billing. */
export function ProductGstSettings({ settings, onChange, onSave }: { settings: ApiSettings; onChange: (patch: Partial<ApiSettings>) => void; onSave: () => void }) {
  const { ratesWith } = useGstRates();

  return (
    <SettingsSection title="GST and HSN" description="Filled in when a product is added. Products already saved keep their own; change many at once from Products → Bulk Actions → Change GST. Please confirm the rates and codes with your accountant." onSave={onSave}>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {PRODUCT_TYPES.map((t) => {
          const value = settings.productGst?.[t.value] ?? DEFAULT_PRODUCT_GST[t.value];
          return (
            <div key={t.value} className="space-y-2">
              <Label htmlFor={`gst-${t.value}`}>{t.label}</Label>
              <Select value={String(value)} onValueChange={(v) => v !== null && onChange({ productGst: { ...(settings.productGst || {}), [t.value]: Number(v) } })}>
                <SelectTrigger id={`gst-${t.value}`} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{ratesWith(value).map((r) => <SelectItem key={r.value} value={String(r.value)}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">HSN
                <Input id={`hsn-${t.value}`} inputMode="numeric" maxLength={8} placeholder="None" className="h-8 text-foreground" value={settings.productHsn?.[t.value] ?? DEFAULT_PRODUCT_HSN[t.value] ?? ""} onChange={(e) => onChange({ productHsn: { ...(settings.productHsn || {}), [t.value]: e.target.value.replace(/\D/g, "") } })} />
              </label>
            </div>
          );
        })}
      </div>
      <div className="mt-6 max-w-sm space-y-2">
        <Label htmlFor="line-gst-by">Who can change GST while billing</Label>
        <Select value={settings.lineGstBy ?? "ADMIN"} onValueChange={(v) => v && onChange({ lineGstBy: v as "ADMIN" | "ALL" })}>
          <SelectTrigger id="line-gst-by" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ADMIN">Only admin</SelectItem><SelectItem value="ALL">All staff</SelectItem></SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">On New Invoice, for one item on one bill. The product keeps its own rate.</p>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">To add or remove a rate, open <Link href="/settings/masters?type=tax" className="text-primary hover:underline">Masters → Tax</Link>.</p>
    </SettingsSection>
  );
}
