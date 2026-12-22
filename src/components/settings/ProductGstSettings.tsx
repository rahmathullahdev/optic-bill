"use client";

import Link from "next/link";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useFetch } from "@/hooks/useApi";
import { useGstRates } from "@/hooks/useGstRates";
import { ApiError, fetchClient } from "@/lib/api-client";
import { DEFAULT_PRODUCT_GST, DEFAULT_PRODUCT_HSN, PRODUCT_TYPES } from "@/lib/products/product-type";
import type { ApiSettings } from "@/services/settings.service";

/** How many saved products of each type carry each GST rate (GET /api/products/gst). */
type GstSummary = Record<string, { total: number; rates: Record<string, number> }>;

/**
 * GST and HSN filled in on a new product of each type, with what the saved products of that type carry and one
 * button to bring them all to the rate chosen here (Bug 29); and who may change GST while billing.
 */
export function ProductGstSettings({ settings, onChange, onSave }: { settings: ApiSettings; onChange: (patch: Partial<ApiSettings>) => void; onSave: () => void }) {
  const { ratesWith } = useGstRates();
  const { data: summary, refetch } = useFetch<{ data: GstSummary }>("/products/gst");
  const [applying, setApplying] = useState<string | null>(null);

  const applyToSaved = async (type: string, label: string, gstPercent: number) => {
    if (!confirm(`Set GST ${gstPercent}% on every saved ${label.toLowerCase()} product? Bills already made keep the rate they were billed with.`)) return;
    setApplying(type);
    try {
      const res = await fetchClient<{ data: { updated: number } }>("/products/gst", { method: "POST", data: { productType: type, gstPercent } });
      toast.success(`GST is now ${gstPercent}% on ${res.data.updated} ${label.toLowerCase()} product${res.data.updated === 1 ? "" : "s"}.`);
      refetch();
    } catch (e) {
      toast.error((e instanceof ApiError && (e.data as { message?: string })?.message) || (e instanceof Error ? e.message : "Could not change the rate"));
    } finally {
      setApplying(null);
    }
  };

  return (
    <SettingsSection title="GST and HSN" description="Filled in when a product is added. Under each type is what the products already saved carry; one click brings them all to the rate chosen here. Please confirm the rates and codes with your accountant." onSave={onSave}>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {PRODUCT_TYPES.map((t) => {
          const value = settings.productGst?.[t.value] ?? DEFAULT_PRODUCT_GST[t.value];
          const saved = summary?.data?.[t.value];
          const others = saved ? Object.entries(saved.rates).filter(([rate]) => Number(rate) !== value) : [];
          const differing = others.reduce((n, [, count]) => n + count, 0);
          return (
            <div key={t.value} className="space-y-2">
              <Label htmlFor={`gst-${t.value}`}>{t.label}</Label>
              <Select value={String(value)} onValueChange={(v) => v !== null && onChange({ productGst: { ...(settings.productGst || {}), [t.value]: Number(v) } })}>
                <SelectTrigger id={`gst-${t.value}`} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{ratesWith(value).map((r) => <SelectItem key={r.value} value={String(r.value)}>{r.label}</SelectItem>)}</SelectContent>
              </Select>
              {saved && saved.total > 0 && (
                <p className="text-xs text-muted-foreground" data-testid={`gst-saved-${t.value}`}>
                  {differing === 0
                    ? `All ${saved.total} saved at ${value}%.`
                    : `${differing} of ${saved.total} saved at ${others.map(([rate, count]) => `${rate}% (${count})`).join(", ")}.`}
                </p>
              )}
              {differing > 0 && (
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={applying !== null} onClick={() => applyToSaved(t.value, t.label, value)} data-testid={`gst-apply-${t.value}`}>
                  {applying === t.value ? "Changing…" : `Set all to ${value}%`}
                </Button>
              )}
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
