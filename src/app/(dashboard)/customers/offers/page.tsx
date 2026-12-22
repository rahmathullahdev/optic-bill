"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Offer, OfferKind, OfferType, ComboSlot, offerKind } from "@/types/offer";
import { OfferService } from "@/services/offer.service";
import { ProductService, ApiProduct } from "@/services/product.service";
import { CategoryService, ApiCategory } from "@/services/category.service";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Trash2, Plus, Edit2, Save, Tag, TicketPercent, Layers, Wand2 } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { formatCurrency } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { SettingsService, ApiSettings } from "@/services/settings.service";
import { fetchClient, rememberResponse, rememberedResponse } from "@/lib/api-client";
import { loadOffersPage, OFFERS_PAGE_STORE_KEY, type OffersPageData } from "@/lib/offers/page-load";
import { BirthdayOfferSettings, DEFAULT_BIRTHDAY_SETTINGS, normaliseBirthdaySettings, describeDiscount, renderBirthdayMessage } from "@/lib/offers/birthday-settings";
import { Cake, Play } from "lucide-react";
import { CouponRegister } from "@/components/customers/CouponRegister";
import { LoyaltyRulesCard } from "@/components/customers/LoyaltyRulesCard";
import { GenerateCouponsDialog } from "@/components/customers/GenerateCouponsDialog";

/**
 * Offers & Coupons (Customers module). One list, three kinds of record:
 * sale offers picked at checkout, coupon codes the customer brings, and
 * combo offers (two items together) like the reference ERP's "Offers".
 */

type Draft = Partial<Offer> & { kind: OfferKind };

const KINDS: { value: OfferKind; label: string; hint: string; icon: typeof Tag }[] = [
  { value: 'DISCOUNT', label: 'Sale offer', hint: 'A running discount staff pick at checkout', icon: Tag },
  { value: 'COUPON', label: 'Coupon code', hint: 'A code the customer brings in', icon: TicketPercent },
  { value: 'COMBO', label: 'Combo offer', hint: 'Two items bought together, e.g. frame + lens', icon: Layers },
];

const emptySlot = (): ComboSlot => ({ categoryIds: [], brands: [], maxPrice: null });

const newDraft = (kind: OfferKind): Draft => ({
  kind,
  type: 'PERCENTAGE',
  value: 0,
  minOrderValue: 0,
  isActive: true,
  applicableProducts: [],
  applicableCategories: [],
  comboSlots: kind === 'COMBO' ? [emptySlot(), emptySlot()] : undefined,
  discountHighPercent: kind === 'COMBO' ? 10 : undefined,
  discountLowPercent: kind === 'COMBO' ? 50 : undefined,
});

const randomCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
};

const rupees = (paise: number | null | undefined) => (paise ? Math.round(paise) / 100 : '');
const toPaise = (v: string) => Math.max(0, Math.round((parseFloat(v) || 0) * 100));
const dateOnly = (v?: string | null) => (v ? String(v).slice(0, 10) : '');

export default function OffersPage() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<'ALL' | OfferKind>('ALL');
  const [generateOpen, setGenerateOpen] = useState(false);
  const [settings, setSettings] = useState<ApiSettings | null>(null);
  const [bday, setBday] = useState<BirthdayOfferSettings>(DEFAULT_BIRTHDAY_SETTINGS);
  const [bdayOpen, setBdayOpen] = useState(false);
  const [bdaySaving, setBdaySaving] = useState(false);
  const [bdayRunning, setBdayRunning] = useState(false);
  const [channels, setChannels] = useState<{ whatsapp: boolean; email: boolean } | null>(null);

  const showPage = (page: OffersPageData) => {
    setOffers(page.offers);
    setCategories(page.categories || []);
    if (page.settings) {
      setSettings(page.settings);
      setBday(normaliseBirthdaySettings(page.settings.birthdayOffer));
    }
    setIsLoading(false);
  };

  // What the page showed last time (or what pointing at its menu link loaded, lib/warm-routes) is shown at once;
  // the fresh answer replaces it (Bug 26).
  const fetchOffers = async () => {
    const kept = rememberedResponse<OffersPageData>(OFFERS_PAGE_STORE_KEY);
    if (kept) showPage(kept);
    try {
      const page = await loadOffersPage();
      rememberResponse(OFFERS_PAGE_STORE_KEY, page);
      showPage(page);
    } catch {
      toast.error("Failed to fetch offers");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchOffers();
  }, []);

  /** After a change only the offers are loaded again; categories and settings stay as they are. */
  const reloadOffers = () => {
    OfferService.getRegister().then(setOffers).catch(() => toast.error("Failed to fetch offers"));
  };

  // Products feed only the editor's product and brand pickers, so they are loaded the first time an offer is opened.
  const productsRequested = useRef(false);
  useEffect(() => {
    if (!draft || productsRequested.current) return;
    productsRequested.current = true;
    ProductService.getProducts()
      .then((rows) => setProducts(rows || []))
      .catch(() => { productsRequested.current = false; toast.error("Could not load products"); });
  }, [draft]);

  const brandOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      const b = (p as { brand?: string | null }).brand;
      if (b && String(b).trim()) set.add(String(b).trim());
    }
    return Array.from(set).sort().map(b => ({ label: b, value: b }));
  }, [products]);

  const categoryOptions = useMemo(() => categories.map(c => ({ label: c.name, value: String(c.id) })), [categories]);
  const productOptions = useMemo(() => products.map(p => ({ label: `${p.name}${p.sku ? ` (${p.sku})` : ''}`, value: String(p.id) })), [products]);
  const categoryName = (id: string) => categories.find(c => String(c.id) === id || String(c.id) === `category.${id}` || `category.${String(c.id)}` === id)?.name || id;

  const set = (patch: Partial<Draft>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const setSlot = (i: number, patch: Partial<ComboSlot>) =>
    setDraft(d => {
      if (!d) return d;
      const slots = [...((d.comboSlots as ComboSlot[]) || [emptySlot(), emptySlot()])];
      slots[i] = { ...slots[i], ...patch };
      return { ...d, comboSlots: slots };
    });

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.name?.trim()) { toast.error("Give the offer a name"); return; }
    if (draft.kind !== 'COMBO' && !(Number(draft.value) > 0)) { toast.error("Enter the discount value"); return; }
    if (draft.kind === 'COUPON' && !draft.code?.trim()) { toast.error("Enter or generate a coupon code"); return; }
    setIsSaving(true);
    try {
      const { id, createdAt, updatedAt, orders, ...payload } = draft as Offer;
      void createdAt; void orders; void updatedAt;
      if (id) {
        await OfferService.updateOffer(id, payload);
        toast.success("Offer updated");
      } else {
        await OfferService.createOffer(payload);
        toast.success("Offer created");
      }
      setDraft(null);
      reloadOffers();
    } catch (error: unknown) {
      const data = (error as { data?: { message?: string } })?.data;
      toast.error(data?.message || (error instanceof Error ? error.message : "Failed to save offer"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this offer? Invoices that already used it are not changed.")) return;
    try {
      await OfferService.deleteOffer(id);
      toast.success("Offer deleted");
      reloadOffers();
    } catch {
      toast.error("Failed to delete offer");
    }
  };

  const toggleActive = async (offer: Offer) => {
    try {
      await OfferService.updateOffer(offer.id, { isActive: !offer.isActive });
      reloadOffers();
    } catch {
      toast.error("Failed to update offer");
    }
  };

  const saveBirthday = async () => {
    setBdaySaving(true);
    try {
      const clean = normaliseBirthdaySettings({ ...bday, enabled: bday.enabled });
      if (bday.enabled && clean.value <= 0) { toast.error("Enter the birthday discount value"); return; }
      const updated = await SettingsService.updateSettings({ birthdayOffer: { ...clean, enabled: bday.enabled } });
      setSettings(updated);
      setBday(normaliseBirthdaySettings(updated.birthdayOffer));
      toast.success(bday.enabled ? "Birthday offer is on. Coupons go out automatically every morning." : "Birthday offer saved");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Failed to save birthday offer");
    } finally {
      setBdaySaving(false);
    }
  };

  const runBirthdayNow = async () => {
    setBdayRunning(true);
    try {
      const res = await fetchClient<{ success: boolean; data: { ran: boolean; reason?: string; created: { name: string; code: string; whatsapp: string; email: string }[]; skipped: number; channels: { whatsapp: boolean; email: boolean } } }>(
        "/cron/birthday-offers?force=1", { method: "POST" }
      );
      const d = res.data;
      setChannels(d.channels);
      if (!d.ran) toast.info(d.reason || "Nothing to do");
      else if (d.created.length === 0) toast.info(`No new birthday coupons today${d.skipped ? ` (${d.skipped} already sent)` : ""}`);
      else toast.success(`${d.created.length} birthday coupon${d.created.length > 1 ? "s" : ""} created: ${d.created.map(c => `${c.name} (${c.code})`).join(", ")}`);
      reloadOffers();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Birthday run failed");
    } finally {
      setBdayRunning(false);
    }
  };

  const birthdayPreview = renderBirthdayMessage(bday.message, {
    name: "Priya", code: "BDAY-7K2Q9M", discount: describeDiscount(bday),
    validUntil: "31 Dec 2026",
    store: settings?.businessName || "Our store",
  });
  const birthdayCouponsSent = offers.filter(o => o.source === 'BIRTHDAY').length;

  const visible = offers.filter(o => filter === 'ALL' || offerKind(o) === filter);
  const counts = { ALL: offers.length, DISCOUNT: 0, COUPON: 0, COMBO: 0 } as Record<'ALL' | OfferKind, number>;
  for (const o of offers) counts[offerKind(o)]++;

  if (isLoading) {
    return (
      <div className="flex justify-center p-8">
        <OpticsLoader size="md" />
      </div>
    );
  }

  const slots = ((draft?.comboSlots as ComboSlot[]) || [emptySlot(), emptySlot()]);

  return (
    <PageContainer
      title="Offers & Coupons"
      description="Sale offers, coupon codes, combo offers and loyalty points applied on the New Invoice screen. Staff discount limits are set under Settings → Discount Rules."
      action={
        <div className="flex flex-wrap gap-2">
          {KINDS.map(k => (
            <Button key={k.value} variant={k.value === 'DISCOUNT' ? 'default' : 'outline'} onClick={() => setDraft(newDraft(k.value))} disabled={!!draft} data-testid={`new-${k.value.toLowerCase()}`}>
              <Plus className="h-4 w-4 mr-2" />
              {k.label}
            </Button>
          ))}
          <Button variant="outline" onClick={() => setGenerateOpen(true)} data-testid="generate-coupons"><Wand2 className="h-4 w-4 mr-2" />Auto generate</Button>
        </div>
      }
    >
      {draft && (
        <Card className="border-primary/20 shadow-sm">
          <CardHeader className="pb-3 bg-muted/30">
            <CardTitle className="text-lg flex items-center gap-2">
              {(() => { const K = KINDS.find(k => k.value === draft.kind)!; return <><K.icon className="h-4 w-4" />{draft.id ? `Edit ${K.label.toLowerCase()}` : `New ${K.label.toLowerCase()}`}</>; })()}
            </CardTitle>
            <p className="text-sm text-muted-foreground">{KINDS.find(k => k.value === draft.kind)?.hint}</p>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
              <div className="space-y-2">
                <Label htmlFor="offer-name">Name</Label>
                <Input id="offer-name" value={draft.name || ""} onChange={e => set({ name: e.target.value })}
                  placeholder={draft.kind === 'COMBO' ? "e.g. Frame + Lens combo" : draft.kind === 'COUPON' ? "e.g. Birthday coupon" : "e.g. Diwali sale"} />
              </div>

              {draft.kind === 'COUPON' ? (
                <div className="space-y-2">
                  <Label htmlFor="offer-code">Coupon code</Label>
                  <div className="flex gap-2">
                    <Input id="offer-code" value={draft.code || ""} onChange={e => set({ code: e.target.value.toUpperCase() })} placeholder="e.g. WELCOME10" className="font-mono uppercase" />
                    <Button type="button" variant="outline" onClick={() => set({ code: randomCode() })} title="Generate a code"><Wand2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 flex flex-col justify-end">
                  <div className="flex items-center space-x-2 h-10">
                    <Switch checked={draft.isActive !== false} onCheckedChange={c => set({ isActive: c })} />
                    <Label>Active</Label>
                  </div>
                </div>
              )}

              {draft.kind !== 'COMBO' && (
                <>
                  <div className="space-y-2">
                    <Label>Discount type</Label>
                    <Select value={draft.type} onValueChange={(val) => set({ type: (val as OfferType) || 'PERCENTAGE', value: 0 })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PERCENTAGE">Percentage (%)</SelectItem>
                        <SelectItem value="FLAT_AMOUNT">Flat amount (₹)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="offer-value">{draft.type === 'FLAT_AMOUNT' ? 'Discount amount (₹)' : 'Discount (%)'}</Label>
                    <Input id="offer-value" type="number" min={0} step={draft.type === 'FLAT_AMOUNT' ? '0.01' : '1'}
                      value={draft.type === 'FLAT_AMOUNT' ? rupees(draft.value) : (draft.value || "")}
                      onChange={e => set({ value: draft.type === 'FLAT_AMOUNT' ? toPaise(e.target.value) : Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })}
                      placeholder={draft.type === 'PERCENTAGE' ? "10" : "500"} />
                  </div>
                </>
              )}

              {draft.kind === 'COMBO' && (
                <>
                  {slots.map((slot, i) => (
                    <div key={i} className="space-y-3 rounded-lg border p-3 md:col-span-1">
                      <div className="font-medium text-sm">Item {i + 1}</div>
                      <div className="space-y-2">
                        <Label>Product type</Label>
                        <MultiSelect options={categoryOptions} selected={slot.categoryIds || []} onChange={sel => setSlot(i, { categoryIds: sel })} placeholder="Any category" />
                      </div>
                      <div className="space-y-2">
                        <Label>Brand</Label>
                        {brandOptions.length > 0 ? (
                          <MultiSelect options={brandOptions} selected={slot.brands || []} onChange={sel => setSlot(i, { brands: sel })} placeholder="All brands" />
                        ) : (
                          <Input value={(slot.brands || []).join(', ')} onChange={e => setSlot(i, { brands: e.target.value.split(',').map(b => b.trim()).filter(Boolean) })} placeholder="All brands (or type names, comma separated)" />
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label>Max retail price (₹, optional)</Label>
                        <Input type="number" min={0} step="0.01" value={rupees(slot.maxPrice)} onChange={e => setSlot(i, { maxPrice: toPaise(e.target.value) || null })} placeholder="No limit" />
                      </div>
                    </div>
                  ))}
                  <div className="space-y-2">
                    <Label htmlFor="offer-high">Discount on higher-priced item (%)</Label>
                    <Input id="offer-high" type="number" min={0} max={100} value={draft.discountHighPercent ?? ""} onChange={e => set({ discountHighPercent: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="offer-low">Discount on lower-priced item (%)</Label>
                    <Input id="offer-low" type="number" min={0} max={100} value={draft.discountLowPercent ?? ""} onChange={e => set({ discountLowPercent: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })} />
                  </div>
                </>
              )}

              {draft.kind === 'COUPON' && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="offer-phone">Customer mobile (optional)</Label>
                    <Input id="offer-phone" value={draft.customerPhone || ""} onChange={e => set({ customerPhone: e.target.value })} placeholder="Only this customer can use it" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="offer-max-uses">Max uses (optional)</Label>
                    <Input id="offer-max-uses" type="number" min={1} value={draft.maxUses ?? ""} onChange={e => set({ maxUses: e.target.value ? Math.max(1, parseInt(e.target.value) || 1) : null })} placeholder="Unlimited" />
                  </div>
                </>
              )}

              <div className="space-y-2">
                <Label htmlFor="offer-min">Minimum bill value (₹)</Label>
                <Input id="offer-min" type="number" min={0} step="0.01" value={rupees(draft.minOrderValue)} onChange={e => set({ minOrderValue: toPaise(e.target.value) })} placeholder="0" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="offer-start">Valid from</Label>
                  <Input id="offer-start" type="date" value={dateOnly(draft.startDate)} onChange={e => set({ startDate: e.target.value || null })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="offer-end">Valid until</Label>
                  <Input id="offer-end" type="date" value={dateOnly(draft.endDate)} onChange={e => set({ endDate: e.target.value || null })} />
                </div>
              </div>

              {draft.kind === 'COUPON' && (
                <div className="space-y-2 flex flex-col justify-end">
                  <div className="flex items-center space-x-2 h-10">
                    <Switch checked={draft.isActive !== false} onCheckedChange={c => set({ isActive: c })} />
                    <Label>Active</Label>
                  </div>
                </div>
              )}

              {draft.kind !== 'COMBO' && (
                <>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Only these products (optional)</Label>
                    <MultiSelect options={productOptions} selected={(draft.applicableProducts || []).map(String)} onChange={sel => set({ applicableProducts: sel })} placeholder="All products" />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Only these categories (optional)</Label>
                    <MultiSelect options={categoryOptions} selected={(draft.applicableCategories || []).map(String)} onChange={sel => set({ applicableCategories: sel })} placeholder="All categories" />
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end space-x-2 pt-6">
              <Button variant="ghost" onClick={() => setDraft(null)} disabled={isSaving}>Cancel</Button>
              <Button onClick={handleSave} disabled={isSaving} data-testid="save-offer">
                <Save className="h-4 w-4 mr-2" />
                {isSaving ? "Saving..." : "Save"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className={bday.enabled ? "border-amber-300/60 bg-amber-50/40 dark:bg-amber-950/10" : ""} data-testid="birthday-offer-card">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-amber-500/15 rounded-lg shrink-0 mt-0.5"><Cake className="h-4 w-4 text-amber-600" /></div>
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  Birthday offer
                  <Badge variant={bday.enabled ? "default" : "secondary"} className={`text-[10px] uppercase font-bold ${bday.enabled ? "bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20" : ""}`}>
                    {bday.enabled ? "Automatic · On" : "Off"}
                  </Badge>
                </CardTitle>
                <p className="text-sm text-muted-foreground mt-1">
                  Every morning the system checks who has a birthday, creates a personal one-time coupon for each customer and sends it by WhatsApp / email.
                  {birthdayCouponsSent > 0 ? ` ${birthdayCouponsSent} sent so far.` : ""}
                  {settings?.birthdayOfferLastRunAt ? ` Last checked ${new Date(settings.birthdayOfferLastRunAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.` : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-2 mr-2">
                <Switch checked={bday.enabled} onCheckedChange={c => { setBday({ ...bday, enabled: c }); setBdayOpen(true); }} aria-label="Birthday offer on" data-testid="birthday-enabled" />
                <Label className="text-sm">On</Label>
              </div>
              <Button variant="outline" size="sm" onClick={runBirthdayNow} disabled={bdayRunning || !bday.enabled} title="Check today's birthdays now" data-testid="birthday-run-now">
                <Play className="h-3.5 w-3.5 mr-2" />{bdayRunning ? "Checking..." : "Run now"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setBdayOpen(o => !o)}>
                <Edit2 className="h-3.5 w-3.5 mr-2" />{bdayOpen ? "Hide" : "Set up"}
              </Button>
            </div>
          </div>
        </CardHeader>
        {bdayOpen && (
          <CardContent className="pt-0">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4">
              <div className="space-y-2">
                <Label>Discount type</Label>
                <Select value={bday.type} onValueChange={(val) => setBday({ ...bday, type: (val as 'PERCENTAGE' | 'FLAT_AMOUNT') || 'PERCENTAGE', value: 0 })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PERCENTAGE">Percentage (%)</SelectItem>
                    <SelectItem value="FLAT_AMOUNT">Flat amount (₹)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="bday-value">{bday.type === 'FLAT_AMOUNT' ? 'Discount amount (₹)' : 'Discount (%)'}</Label>
                <Input id="bday-value" type="number" min={0} step={bday.type === 'FLAT_AMOUNT' ? '0.01' : '1'}
                  value={bday.type === 'FLAT_AMOUNT' ? rupees(bday.value) : (bday.value || "")}
                  onChange={e => setBday({ ...bday, value: bday.type === 'FLAT_AMOUNT' ? toPaise(e.target.value) : Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="bday-min">Minimum bill value (₹)</Label>
                <Input id="bday-min" type="number" min={0} step="0.01" value={rupees(bday.minOrderValue)} onChange={e => setBday({ ...bday, minOrderValue: toPaise(e.target.value) })} placeholder="0" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="bday-before">Send how many days before the birthday</Label>
                <Input id="bday-before" type="number" min={0} max={30} value={bday.daysBefore} onChange={e => setBday({ ...bday, daysBefore: Math.min(30, Math.max(0, parseInt(e.target.value) || 0)) })} />
                <p className="text-[11px] text-muted-foreground">0 = on the birthday itself</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="bday-after">Coupon valid for how many days after</Label>
                <Input id="bday-after" type="number" min={0} max={60} value={bday.daysAfter} onChange={e => setBday({ ...bday, daysAfter: Math.min(60, Math.max(0, parseInt(e.target.value) || 0)) })} />
              </div>
              <div className="space-y-2">
                <Label>Send by</Label>
                <div className="flex flex-col gap-2 pt-1">
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={bday.sendWhatsApp} onChange={e => setBday({ ...bday, sendWhatsApp: e.target.checked })} /> WhatsApp{channels && !channels.whatsapp ? <span className="text-[11px] text-muted-foreground">(API not connected: send from Marketing Hub with one click)</span> : null}</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={bday.sendEmail} onChange={e => setBday({ ...bday, sendEmail: e.target.checked })} /> Email{channels && !channels.email ? <span className="text-[11px] text-muted-foreground">(email API not connected)</span> : null}</label>
                </div>
              </div>
              <div className="space-y-2 md:col-span-3">
                <Label htmlFor="bday-message">Message</Label>
                <Textarea id="bday-message" rows={3} value={bday.message} onChange={e => setBday({ ...bday, message: e.target.value })} />
                <p className="text-[11px] text-muted-foreground">You can use {"{name} {code} {discount} {validUntil} {store}"}. Preview: <span className="italic">{birthdayPreview}</span></p>
              </div>
            </div>
            <div className="flex justify-end space-x-2 pt-4">
              <Button variant="ghost" onClick={() => { setBday(normaliseBirthdaySettings(settings?.birthdayOffer)); setBdayOpen(false); }} disabled={bdaySaving}>Cancel</Button>
              <Button onClick={saveBirthday} disabled={bdaySaving} data-testid="birthday-save">
                <Save className="h-4 w-4 mr-2" />{bdaySaving ? "Saving..." : "Save birthday offer"}
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      <LoyaltyRulesCard />

      <div className="flex gap-2 flex-wrap">
        {(['ALL', 'DISCOUNT', 'COUPON', 'COMBO'] as const).map(k => (
          <Button key={k} size="sm" variant={filter === k ? 'default' : 'outline'} onClick={() => setFilter(k)}>
            {k === 'ALL' ? 'All' : KINDS.find(x => x.value === k)?.label} ({counts[k]})
          </Button>
        ))}
      </div>

      <GenerateCouponsDialog open={generateOpen} onOpenChange={setGenerateOpen} onDone={() => { setFilter('COUPON'); reloadOffers(); }} />

      {filter === 'COUPON' ? (
        <CouponRegister coupons={visible} shopName={settings?.businessName} onDelete={handleDelete} onEdit={(o) => { setDraft({ ...o, kind: 'COUPON' }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      ) : <Card>
        <CardContent className="p-0">
          <div className="divide-y">
            {visible.length === 0 && !draft && (
              <div className="p-8 text-center text-muted-foreground flex flex-col items-center justify-center">
                <Tag className="h-8 w-8 mb-3 opacity-20" />
                <p>No offers yet.</p>
                <Button variant="link" onClick={() => setDraft(newDraft('DISCOUNT'))}>Create your first offer</Button>
              </div>
            )}
            {visible.map(offer => {
              const kind = offerKind(offer);
              const K = KINDS.find(k => k.value === kind)!;
              const comboSlots = (offer.comboSlots || []) as ComboSlot[];
              return (
                <div key={offer.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between hover:bg-muted/30 transition-colors gap-4" data-testid={`offer-row-${offer.id}`}>
                  <div className="flex items-start gap-4">
                    <div className="p-2 bg-primary/10 rounded-lg shrink-0 mt-1">
                      <K.icon className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                      <div className="font-semibold flex items-center gap-2 flex-wrap">
                        {offer.name}
                        <Badge variant="outline" className="text-[10px] uppercase font-bold">{K.label}</Badge>
                        {!offer.isActive ? (
                          <Badge variant="secondary" className="text-[10px] uppercase font-bold text-muted-foreground">Inactive</Badge>
                        ) : (
                          <Badge variant="default" className="text-[10px] uppercase font-bold bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20">Active</Badge>
                        )}
                        {offer.code && (
                          <Badge variant="outline" className="text-[10px] uppercase font-mono tracking-wider">CODE: {offer.code}</Badge>
                        )}
                        {offer.source === 'BIRTHDAY' && (
                          <Badge variant="outline" className="text-[10px] uppercase font-bold border-amber-400 text-amber-700"><Cake className="h-3 w-3 mr-1" />Birthday · auto</Badge>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground mt-1.5 flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-foreground">
                          {kind === 'COMBO'
                            ? `${offer.discountHighPercent || 0}% on higher-priced + ${offer.discountLowPercent || 0}% on lower-priced`
                            : offer.type === 'PERCENTAGE' ? `${offer.value}% OFF` : `${formatCurrency(offer.value)} OFF`}
                        </span>
                        {kind === 'COMBO' && comboSlots.length === 2 && (
                          <>
                            <span className="text-muted-foreground/30">•</span>
                            <span>
                              {comboSlots.map((s, i) => `${(s.categoryIds || []).map(categoryName).join('/') || 'Any item'}${s.brands?.length ? ` (${s.brands.join(', ')})` : ''}${s.maxPrice ? ` ≤ ${formatCurrency(s.maxPrice)}` : ''}`).join(' + ')}
                            </span>
                          </>
                        )}
                        {offer.minOrderValue > 0 && (
                          <>
                            <span className="text-muted-foreground/30">•</span>
                            <span>Min bill {formatCurrency(offer.minOrderValue)}</span>
                          </>
                        )}
                        {(offer.startDate || offer.endDate) && (
                          <>
                            <span className="text-muted-foreground/30">•</span>
                            <span>{offer.startDate ? `From ${dateOnly(offer.startDate)}` : ''}{offer.startDate && offer.endDate ? ' ' : ''}{offer.endDate ? `until ${dateOnly(offer.endDate)}` : ''}</span>
                          </>
                        )}
                        {kind === 'COUPON' && (
                          <>
                            <span className="text-muted-foreground/30">•</span>
                            <span>Used {offer.usedCount || 0}{offer.maxUses ? ` of ${offer.maxUses}` : ''}</span>
                            {offer.customerPhone && <><span className="text-muted-foreground/30">•</span><span>Only {offer.customerPhone}</span></>}
                            {offer.delivery && (
                              <><span className="text-muted-foreground/30">•</span>
                              <span title={[offer.delivery.whatsappDetail, offer.delivery.emailDetail].filter(Boolean).join(' / ')}>
                                WhatsApp {offer.delivery.whatsapp === 'sent' ? 'sent' : offer.delivery.whatsapp === 'failed' ? 'failed' : 'manual'} · Email {offer.delivery.email === 'sent' ? 'sent' : offer.delivery.email === 'failed' ? 'failed' : 'not sent'}
                              </span></>
                            )}
                          </>
                        )}
                        {((offer.applicableProducts?.length || 0) > 0 || (offer.applicableCategories?.length || 0) > 0) && (
                          <>
                            <span className="text-muted-foreground/30">•</span>
                            <span>Specific items only</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0 ml-12 sm:ml-0">
                    <Switch checked={offer.isActive !== false} onCheckedChange={() => toggleActive(offer)} aria-label="Active" />
                    <Button variant="outline" size="sm" onClick={() => setDraft({ ...offer, kind })}>
                      <Edit2 className="h-3.5 w-3.5 mr-2" />
                      Edit
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => handleDelete(offer.id)} className="text-destructive hover:bg-destructive/10 hover:text-destructive border-transparent">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>}
    </PageContainer>
  );
}
