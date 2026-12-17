"use client";

import Link from "next/link";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useGstRates } from "@/hooks/useGstRates";
import { DEFAULT_PRODUCT_GST, PRODUCT_TYPES } from "@/lib/products/product-type";
import type { ApiSettings } from "@/services/settings.service";

/** GST filled in on a new product of each type; saved products keep the rate they have. */
export function ProductGstSettings({ settings, onChange, onSave }: { settings: ApiSettings; onChange: (patch: Partial<ApiSettings>) => void; onSave: () => void }) {
  const { ratesWith } = useGstRates();

  return (
    <SettingsSection title="GST on new products" description="The rate filled in when a product is added. Products already saved keep their own rate. Please confirm the rates with your accountant." onSave={onSave}>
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
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">To add or remove a rate, open <Link href="/settings/masters?type=tax" className="text-primary hover:underline">Masters → Tax</Link>.</p>
    </SettingsSection>
  );
}
