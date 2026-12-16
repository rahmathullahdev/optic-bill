"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageContainer } from "@/components/layout/PageContainer";
import { ProductOrderSelector } from "@/components/orders/ProductOrderSelector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { dayKey } from "@/lib/dates";
import type { FreePackage } from "@/lib/products/free-packages";

const DATES = { createdAt: "Created on", updatedAt: "Last updated on" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN");

function PackageDialog({ pack, onClose, onSaved }: { pack: FreePackage | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(pack?.name || "");
  const [items, setItems] = useState<FreePackage["items"]>(pack?.items || []);
  const [isActive, setIsActive] = useState(pack?.isActive !== false);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await fetchClient(pack ? `/free-packages/${pack.id}` : "/free-packages", { method: pack ? "PUT" : "POST", data: { name, items, isActive } });
      toast.success(`${name} saved`);
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not save the package");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{pack ? `Edit ${pack.name}` : "New free package"}</DialogTitle><DialogDescription>Staff add it to a bill with one click. The items are free, and their stock still goes down.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="package-name">Name</Label><Input id="package-name" maxLength={60} placeholder="For example: Case and cloth" value={name} onChange={(e) => setName(e.target.value)} /></div>
          {items.map((item) => (
            <div key={item.productId} className="flex items-center gap-2 text-sm" data-testid="package-item">
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <Input type="number" min={1} max={99} aria-label={`Quantity of ${item.name}`} className="w-20" value={item.quantity} onChange={(e) => setItems((all) => all.map((x) => (x.productId === item.productId ? { ...x, quantity: Math.min(99, Math.max(1, Math.round(Number(e.target.value)) || 1)) } : x)))} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${item.name}`} onClick={() => setItems((all) => all.filter((x) => x.productId !== item.productId))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <ProductOrderSelector onAdd={(p) => setItems((all) => (all.some((x) => x.productId === p.id) ? all : [...all, { productId: p.id, name: p.name, quantity: 1 }]))} />
          <label className="flex items-center gap-2 text-sm"><input id="package-active" type="checkbox" className="h-4 w-4" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />Show on New Invoice</label>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button id="package-save" disabled={saving || !name.trim() || !items.length} onClick={save}>{saving ? "Saving…" : "Save"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Packages() {
  const { data: res, isLoading, error, refetch } = useFetch<{ data: FreePackage[] }>("/free-packages");
  const [search, setSearch] = useState("");
  const [field, setField] = useState<keyof typeof DATES>("createdAt");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editing, setEditing] = useState<FreePackage | "new" | null>(null);
  const q = search.trim().toLowerCase();
  const rows = (res?.data || []).filter((p) => {
    const on = dayKey(new Date(p[field]));
    return (!q || p.name.toLowerCase().includes(q) || p.items.some((i) => i.name.toLowerCase().includes(q))) && (!from || on >= from) && (!to || on <= to);
  });

  const remove = async (p: FreePackage) => {
    if (!window.confirm(`Delete the package ${p.name}? Bills already made keep their items.`)) return;
    try { await fetchClient(`/free-packages/${p.id}`, { method: "DELETE" }); toast.success(`${p.name} deleted`); refetch(); } catch (err: any) { toast.error(err?.data?.message || err?.message || "Could not delete the package"); }
  };

  return (
    <PageContainer title="Free Packages" description="Items given free together with a bill, such as a case and a cloth."
      action={<Button id="package-new" onClick={() => setEditing("new")}><Plus className="mr-2 h-4 w-4" />New Package</Button>}>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="relative w-full sm:w-72"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input id="package-search" className="pl-8" placeholder="Package or item name" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <Select value={field} onValueChange={(v) => v && setField(v as keyof typeof DATES)}>
          <SelectTrigger className="w-44"><SelectValue>{DATES[field]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(DATES).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Input type="date" aria-label="From date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} /><span className="text-sm text-muted-foreground">to</span><Input type="date" aria-label="To date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="rounded-md border bg-card overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Package</TableHead><TableHead>Items</TableHead><TableHead>Created</TableHead><TableHead>Updated</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {isLoading || error || !rows.length ? (
              <TableRow><TableCell colSpan={6} className="h-24 text-center text-muted-foreground">{error ? "Could not load the packages. Reload the page to try again." : isLoading ? "Loading packages…" : "No packages found."}</TableCell></TableRow>
            ) : rows.map((p) => (
              <TableRow key={p.id} data-testid="package-row">
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>{p.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</TableCell>
                <TableCell>{day(p.createdAt)}</TableCell><TableCell>{day(p.updatedAt)}</TableCell>
                <TableCell><Badge variant={p.isActive === false ? "outline" : "secondary"}>{p.isActive === false ? "Hidden" : "Active"}</Badge></TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit" onClick={() => setEditing(p)}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Delete" onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {editing && <PackageDialog key={editing === "new" ? "new" : editing.id} pack={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refetch} />}
    </PageContainer>
  );
}

export default function FreePackagesPage() {
  return <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}><Packages /></ProtectedRoute>;
}
