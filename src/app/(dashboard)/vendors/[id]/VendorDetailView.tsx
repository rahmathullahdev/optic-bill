"use client";

import { useServed, type Served } from "@/lib/served";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionCard } from "@/components/dashboard/SectionCard";
import { ReportCard } from "@/components/reports/ReportCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { EmptyState } from "@/components/shared/EmptyState";
import { fetchClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/utils";
import { INDIAN_STATES } from "@/lib/india-states";
import type { VendorLedger } from "@/lib/vendors/ledger";
import { RecordVendorPaymentDialog } from "@/components/vendors/RecordVendorPaymentDialog";
import { ApiVendor } from "@/services/vendor.service";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Wallet, ShoppingBag, Undo2, Scale, Loader2 } from "lucide-react";

const TYPE_LABEL: Record<string, string> = { OPENING: "Opening", PURCHASE: "Purchase", RETURN: "Return", PAYMENT: "Payment", ADJUSTMENT: "Adjustment" };
const fmtDate = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-IN") : "—");

export type VendorDetailBundle = { vendor: ApiVendor; ledger: VendorLedger };

/** The supplier and ledger arrive with the page (page.tsx); the browser loads them only when that cannot stand (lib/served). */
export function VendorDetailView({ id, served }: { id: string; served: Served<VendorDetailBundle> | null }) {
  const { data: first, fresh } = useServed(served);
  const router = useRouter();
  const [vendor, setVendor] = useState<ApiVendor | null>(first?.vendor ?? null);
  const [ledger, setLedger] = useState<VendorLedger | null>(first?.ledger ?? null);
  const [loading, setLoading] = useState(!first);
  const [missing, setMissing] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const load = async () => {
    try {
      const [v, l] = await Promise.all([
        fetchClient<{ success: boolean; data: any }>(`/vendors/${encodeURIComponent(id)}`),
        fetchClient<{ success: boolean; data: VendorLedger }>(`/vendors/${encodeURIComponent(id)}/ledger`),
      ]);
      setVendor({ ...v.data, id: String(v.data.id), name: v.data.name || v.data.companyName });
      setLedger(l.data);
    } catch {
      setMissing(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (fresh) return;
    let alive = true;
    Promise.resolve().then(() => { if (alive) void load(); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) return <PageContainer title="Supplier"><div className="flex h-64 items-center justify-center"><OpticsLoader size="lg" /></div></PageContainer>;
  if (missing || !vendor || !ledger) return <PageContainer title="Supplier"><EmptyState title="Supplier not found" description="This supplier does not exist or was removed." actionLabel="Back to Vendors" actionHref="/vendors" /></PageContainer>;

  const s = ledger.summary;
  return (
    <PageContainer
      title={vendor.name}
      description={[vendor.code, vendor.contactPerson, vendor.phone, vendor.email, vendor.gstNumber ? `GSTIN ${vendor.gstNumber}` : "", vendor.state].filter(Boolean).join(" · ") || "Supplier account"}
      action={
        <>
          <Button variant="outline" asChild><Link href="/vendors"><ArrowLeft className="mr-2 h-4 w-4" />Back</Link></Button>
          <Button variant="outline" onClick={() => setEditOpen(true)} id="vendor-edit"><Pencil className="mr-2 h-4 w-4" />Edit</Button>
          <Button onClick={() => setPayOpen(true)} id="vendor-pay"><Wallet className="mr-2 h-4 w-4" />Record Payment</Button>
        </>
      }
    >
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <ReportCard title="Purchases" value={formatCurrency(s.purchases)} icon={ShoppingBag} description={`Last bill ${fmtDate(s.lastPurchaseAt)}`} />
        <ReportCard title="Returns" value={formatCurrency(s.returns)} icon={Undo2} description="Goods sent back" />
        <ReportCard title="Paid" value={formatCurrency(s.payments)} icon={Wallet} description={`Last payment ${fmtDate(s.lastPaymentAt)}`} />
        <ReportCard title={s.balance >= 0 ? "Payable" : "Advance with supplier"} value={formatCurrency(Math.abs(s.balance))} icon={Scale} description={s.balance > 0 ? "Amount still owed to this supplier" : s.balance < 0 ? "Paid more than billed" : "Settled"} />
      </div>

      {vendor.address && <p className="text-sm text-muted-foreground mb-4">{vendor.address}</p>}

      <SectionCard title="Account statement" description="Every purchase bill, return and payment with the running balance owed.">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Details</TableHead>
                <TableHead className="text-right">Bill (Cr)</TableHead>
                <TableHead className="text-right">Paid / Returned (Dr)</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ledger.rows.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">No purchases or payments recorded for this supplier yet.</TableCell></TableRow>
              ) : ledger.rows.map((r) => (
                <TableRow key={`${r.type}-${r.id}`} data-testid="vendor-ledger-row">
                  <TableCell className="whitespace-nowrap">{fmtDate(r.date)}</TableCell>
                  <TableCell><span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${r.type === "PURCHASE" ? "border-amber-500/40 text-amber-700" : r.type === "PAYMENT" ? "border-emerald-500/40 text-emerald-700" : "border-border text-muted-foreground"}`}>{TYPE_LABEL[r.type] || r.type}</span></TableCell>
                  <TableCell className="font-mono text-sm">{r.purchaseId && r.type === "PURCHASE" ? <Link href={`/purchases?search=${encodeURIComponent(r.reference)}`} className="hover:underline">{r.reference}</Link> : r.reference}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{r.description}</TableCell>
                  <TableCell className="text-right font-mono">{r.credit ? formatCurrency(r.credit) : ""}</TableCell>
                  <TableCell className="text-right font-mono">{r.debit ? formatCurrency(r.debit) : ""}</TableCell>
                  <TableCell className="text-right font-mono font-semibold">{formatCurrency(r.balance)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      <RecordVendorPaymentDialog open={payOpen} onOpenChange={setPayOpen} vendor={vendor} ledger={ledger} onSaved={load} />
      <EditVendorDialog open={editOpen} onOpenChange={setEditOpen} vendor={vendor} onSaved={(v) => { setVendor(v); load(); router.refresh(); }} />
    </PageContainer>
  );
}

function EditVendorDialog({ open, onOpenChange, vendor, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; vendor: ApiVendor; onSaved: (v: ApiVendor) => void }) {
  const [form, setForm] = useState({ name: vendor.name || "", contactPerson: vendor.contactPerson || "", phone: vendor.phone || "", email: vendor.email || "", gstNumber: vendor.gstNumber || "", state: vendor.state || "", address: vendor.address || "", openingBalance: vendor.openingBalance ? String(vendor.openingBalance / 100) : "" });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.name.trim()) return toast.error("Supplier name is required");
    const gst = form.gstNumber.trim().toUpperCase();
    if (gst && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gst)) return toast.error("GST number must be 15 characters");
    setSaving(true);
    try {
      const res = await fetchClient<{ success: boolean; data: any }>(`/vendors/${encodeURIComponent(vendor.id)}`, {
        method: "PUT",
        data: { name: form.name.trim(), contactPerson: form.contactPerson.trim(), phone: form.phone.trim(), email: form.email.trim(), gstNumber: gst || undefined, state: form.state.trim() || undefined, address: form.address.trim(), openingBalance: form.openingBalance.trim() ? Math.round(parseFloat(form.openingBalance) * 100) || 0 : 0 },
      });
      toast.success("Supplier updated");
      onOpenChange(false);
      onSaved({ ...res.data, id: String(res.data.id), name: res.data.name || res.data.companyName });
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not update supplier");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]" id="vendor-edit-dialog">
        <DialogHeader><DialogTitle>Edit supplier</DialogTitle><DialogDescription>Contact details, GST and the opening balance owed when you started using the system.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-1">
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ve-name">Supplier name *</Label><Input id="ve-name" value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ve-contact">Contact person</Label><Input id="ve-contact" value={form.contactPerson} onChange={(e) => set("contactPerson", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ve-phone">Phone</Label><Input id="ve-phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ve-email">Email</Label><Input id="ve-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ve-gst">GST number</Label><Input id="ve-gst" maxLength={15} className="uppercase" value={form.gstNumber} onChange={(e) => set("gstNumber", e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="ve-state">State</Label><Input id="ve-state" list="ve-state-list" value={form.state} onChange={(e) => set("state", e.target.value)} autoComplete="off" /><datalist id="ve-state-list">{INDIAN_STATES.map((s) => <option key={s} value={s} />)}</datalist></div>
          <div className="space-y-1.5"><Label htmlFor="ve-opening">Opening balance owed (₹)</Label><Input id="ve-opening" type="number" step="0.01" value={form.openingBalance} onChange={(e) => set("openingBalance", e.target.value)} placeholder="0.00" /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="ve-address">Address</Label><Input id="ve-address" value={form.address} onChange={(e) => set("address", e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving} id="vendor-edit-save">{saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
