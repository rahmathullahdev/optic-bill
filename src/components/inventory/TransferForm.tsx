"use client";

import { useState } from "react";
import { Loader2, Package, ScanBarcode, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useBranches } from "@/hooks/useBranches";
import { fetchClient } from "@/lib/api-client";
import { branchTaxRule, transferLineTotals, transferTotals, type StockTransfer, type TransferLine } from "@/lib/inventory/transfers";
import { formatCurrency } from "@/lib/utils";
import { ApiProduct, ProductService } from "@/services/product.service";

interface Row extends TransferLine { available: number; priceText: string; units: boolean }
interface Checked { lines: { product: any; available: number; quantity: number; unitBarcodes: string[] }[]; invalid: { barcode: string; reason: string }[] }

const paise = (v: string) => Math.round((parseFloat(v) || 0) * 100);

/** Sends stock from one branch to another, as a plain transfer or on a GST bill. */
export function TransferForm({ onSent }: { onSent: (t: StockTransfer) => void }) {
  const { branches, current, stockIn } = useBranches();
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [billed, setBilled] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [scan, setScan] = useState("");
  const [comment, setComment] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [invalid, setInvalid] = useState<Checked["invalid"]>([]);
  const [busy, setBusy] = useState(false);

  const from = branches.find((b) => String(b.id) === fromId) || current;
  const to = branches.find((b) => String(b.id) === toId && b.id !== from?.id);
  const rule = billed ? branchTaxRule(from?.gstNumber, to?.gstNumber) : "NONE";
  const items: TransferLine[] = rows.map((r) => ({ productId: r.productId, productName: r.productName, quantity: r.quantity, unitBarcodes: r.units ? r.unitBarcodes : undefined, ...(billed ? { price: paise(r.priceText), gstPercent: r.gstPercent } : {}) }));
  const totals = transferTotals(items, rule);

  const add = async (body: { barcodes?: string[]; productIds?: string[] }) => {
    if (!from) return;
    setBusy(true);
    try {
      const { data } = await fetchClient<{ data: Checked }>("/inventory/transfers/check", { method: "POST", data: { branchId: String(from.id), ...body } });
      const bad = [...data.invalid];
      const next = [...rows];
      for (const line of data.lines) {
        const p = line.product;
        const at = next.findIndex((r) => r.productId === p.id);
        const old = next[at];
        const units = p.unitBarcodes === true;
        if (line.available < 1) { bad.push({ barcode: p.name, reason: `None in stock at ${from.name}` }); continue; }
        if (!old) {
          next.push({ productId: p.id, productName: p.name, sku: p.sku, barcode: p.barcode, quantity: line.quantity, unitBarcodes: line.unitBarcodes, available: line.available, priceText: String((Number(p.costPrice) || 0) / 100), gstPercent: Number(p.gstPercent) || 0, units });
          continue;
        }
        const fresh = line.unitBarcodes.filter((c) => !old.unitBarcodes?.includes(c));
        for (const c of line.unitBarcodes) if (!fresh.includes(c)) bad.push({ barcode: c, reason: "Already on this transfer" });
        const extra = line.unitBarcodes.length ? fresh.length : line.quantity;
        if (old.quantity + extra > line.available) bad.push({ barcode: p.name, reason: `Only ${line.available} in stock` });
        next[at] = { ...old, available: line.available, quantity: Math.min(line.available, old.quantity + extra), unitBarcodes: [...(old.unitBarcodes || []), ...fresh] };
      }
      setRows(next);
      setInvalid(bad);
      if (bad.length === 1 && !data.lines.length) toast.error(`${bad[0].barcode}: ${bad[0].reason}`);
      return bad.length === 0;
    } catch (e: any) {
      toast.error(e?.message || "Could not check this barcode");
    } finally {
      setBusy(false);
    }
  };

  const change = (id: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.productId === id ? { ...r, ...patch } : r)));
  // Stock differs per branch, so the list starts again when the sending branch changes.
  const chooseFrom = (id: string) => { setFromId(id); setRows([]); setInvalid([]); if (id === toId) setToId(""); };

  const send = async () => {
    if (!from || !to) return void toast.error("Choose the branch the goods go to");
    if (!rows.length) return void toast.error("Add at least one product");
    setBusy(true);
    try {
      const res = await fetchClient<{ data: StockTransfer }>("/inventory/transfers", { method: "POST", data: { fromBranchId: String(from.id), toBranchId: String(to.id), comment: comment.trim() || undefined, billed, items } });
      toast.success(`${res.data.transferNumber} sent. ${to.name} now has to receive it.`);
      setRows([]); setComment(""); setInvalid([]);
      onSent(res.data);
    } catch (e: any) {
      toast.error(e?.message || "Could not send this transfer");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-2">
          <Label>From branch</Label>
          <Select value={from ? String(from.id) : ""} onValueChange={(v) => v && chooseFrom(v)}>
            <SelectTrigger id="transfer-from" className="w-full"><SelectValue>{from?.name}</SelectValue></SelectTrigger>
            <SelectContent>{branches.map((b) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>To branch</Label>
          <Select value={to ? toId : ""} onValueChange={(v) => setToId(v || "")}>
            <SelectTrigger id="transfer-to" className="w-full"><SelectValue>{to?.name || "Choose a branch"}</SelectValue></SelectTrigger>
            <SelectContent>{branches.filter((b) => b.id !== from?.id).map((b) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="transfer-comment">Comment</Label>
          <Input id="transfer-comment" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Optional" />
        </div>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <Switch id="transfer-billed" checked={billed} onCheckedChange={setBilled} />
        <span><span className="font-medium">Inter-branch sale</span><span className="block text-muted-foreground">Puts prices and GST on a bill. Use this when the branches have different GSTINs.</span></span>
      </label>
      {billed && to && rule === "NONE" && <p className="text-sm text-amber-700 dark:text-amber-400">No GST will be added: enter the GSTIN of both branches under Settings, Branches.</p>}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative sm:w-64">
          <ScanBarcode className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="transfer-scan" aria-label="Scan a barcode" className="pl-9" placeholder="Scan a barcode" value={scan} onChange={(e) => setScan(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && scan.trim() && !busy) { e.preventDefault(); void add({ barcodes: [scan.trim()] }); setScan(""); } }} />
        </div>
        <div className="flex-1">
          <SearchPicker<ApiProduct>
            id="transfer-product" placeholder="Or search a product by name, SKU or brand" icon={<Package className="h-4 w-4 shrink-0" />} searchPlaceholder="Type to search products"
            load={(search) => ProductService.getProducts({ search, limit: 40 })} getKey={(p) => p.id} onSelect={(p) => void add({ productIds: [p.id] })}
            renderItem={(p) => <div className="flex flex-1 justify-between gap-3"><span>{p.name}<span className="block text-xs text-muted-foreground">{p.sku}</span></span><span className="text-xs text-muted-foreground">{stockIn(p, from?.id)} here</span></div>}
          />
        </div>
        <Button variant="outline" id="transfer-paste" onClick={() => setPasteOpen(true)}>Paste barcodes</Button>
      </div>

      {invalid.length > 0 && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm" data-testid="transfer-invalid">
          <div className="font-medium">{invalid.length} not added</div>
          <ul className="mt-1 max-h-32 overflow-y-auto">{invalid.map((i, n) => <li key={n}>{i.barcode}: {i.reason}</li>)}</ul>
        </div>
      )}

      <div className="rounded-md border overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Product</TableHead><TableHead className="text-right">In stock here</TableHead><TableHead className="w-28">Quantity</TableHead>{billed && <><TableHead className="w-32">Price ₹</TableHead><TableHead className="w-24">GST %</TableHead><TableHead className="text-right">Total</TableHead></>}<TableHead className="w-12" /></TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 ? <TableRow><TableCell colSpan={billed ? 7 : 4} className="h-20 text-center text-muted-foreground">Scan or search the products to send.</TableCell></TableRow> : rows.map((r, i) => (
              <TableRow key={r.productId} data-testid="transfer-row">
                <TableCell><div className="font-medium">{r.productName}</div><div className="text-xs text-muted-foreground">{r.units ? (r.unitBarcodes?.length ? `Pieces ${r.unitBarcodes.join(", ")}` : "The oldest pieces will be sent") : r.sku}</div></TableCell>
                <TableCell className="text-right">{r.available}</TableCell>
                <TableCell><Input type="number" aria-label={`Quantity of ${r.productName}`} min={Math.max(1, r.unitBarcodes?.length || 0)} max={r.available} value={r.quantity} onChange={(e) => change(r.productId, { quantity: Math.min(r.available, Math.max(1, r.unitBarcodes?.length || 0, parseInt(e.target.value, 10) || 1)) })} /></TableCell>
                {billed && <>
                  <TableCell><Input type="number" min={0} step="0.01" aria-label={`Price of ${r.productName}`} value={r.priceText} onChange={(e) => change(r.productId, { priceText: e.target.value })} /></TableCell>
                  <TableCell><Input type="number" min={0} max={50} disabled={rule === "NONE"} aria-label={`GST of ${r.productName}`} value={r.gstPercent} onChange={(e) => change(r.productId, { gstPercent: Math.min(50, Math.max(0, parseFloat(e.target.value) || 0)) })} /></TableCell>
                  <TableCell className="text-right">{formatCurrency(transferLineTotals(items[i], rule).total)}</TableCell>
                </>}
                <TableCell><Button variant="ghost" size="icon" aria-label={`Remove ${r.productName}`} onClick={() => setRows((all) => all.filter((x) => x.productId !== r.productId))}><Trash2 className="h-4 w-4" /></Button></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          {rows.reduce((s, r) => s + r.quantity, 0)} pieces{billed ? `. Taxable ${formatCurrency(totals.taxableTotal)}, GST ${formatCurrency(totals.taxTotal)}, ` : ""}{billed && <strong className="text-foreground">total {formatCurrency(totals.netAmount)}</strong>}
        </div>
        <Button id="transfer-send" onClick={send} disabled={busy || !rows.length || !to}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send to {to?.name || "branch"}</Button>
      </div>

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Paste barcodes</DialogTitle><DialogDescription>One barcode per line, or separated by commas. Up to 2,000 at a time. Repeat a product barcode to send more than one.</DialogDescription></DialogHeader>
          <Textarea id="transfer-paste-text" aria-label="Barcodes" rows={10} value={paste} onChange={(e) => setPaste(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasteOpen(false)}>Cancel</Button>
            <Button id="transfer-paste-add" disabled={busy || !paste.trim()} onClick={async () => { await add({ barcodes: paste.split(/[\s,;]+/).filter(Boolean) }); setPaste(""); setPasteOpen(false); }}>Check and add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
