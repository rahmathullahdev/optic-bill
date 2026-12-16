"use client";

import { useState } from "react";
import { Download, Package } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PowerGrid } from "@/components/inventory/PowerGrid";
import { PowerStockDialog } from "@/components/inventory/PowerStockDialog";
import { PageContainer } from "@/components/layout/PageContainer";
import { SearchPicker } from "@/components/shared/SearchPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFetch } from "@/hooks/useApi";
import { exportToXLSX } from "@/lib/export";
import { parsePowerKey, powerKey, powerLabel, powerTotal } from "@/lib/inventory/powers";
import { formatCurrency } from "@/lib/utils";
import { ApiProduct, ProductService } from "@/services/product.service";

interface Lens { id: string; name: string; sku: string; brand: string; sellingPrice: number; powerStock: Record<string, number>; powerStockAdd: boolean; stock: number }

/** Finds who has a power: every lens with it in stock. */
function PowerSearch({ lenses }: { lenses: Lens[] }) {
  const [eye, setEye] = useState({ sph: "", cyl: "", add: "" });
  const asked = eye.sph.trim() !== "" || eye.cyl.trim() !== "";
  const want = parsePowerKey(powerKey(eye));
  const found = !asked ? [] : lenses.flatMap((l) => Object.entries(l.powerStock).filter(([k, n]) => {
    const p = parsePowerKey(k);
    return n > 0 && p.sph === want.sph && p.cyl === want.cyl && (!want.add || p.add === want.add);
  }).map(([k, n]) => ({ lens: l, key: k, n })));
  return (
    <div className="space-y-4">
      <div className="grid max-w-lg grid-cols-3 gap-3">
        {(["sph", "cyl", "add"] as const).map((f) => <div key={f} className="space-y-1"><Label htmlFor={`power-${f}`}>{f === "add" ? "Addition" : f.toUpperCase()}</Label><Input id={`power-${f}`} placeholder={f === "sph" ? "-2.00" : f === "cyl" ? "-0.50" : "Any"} value={eye[f]} onChange={(e) => setEye((v) => ({ ...v, [f]: e.target.value }))} /></div>)}
      </div>
      {asked && <p className="text-sm text-muted-foreground">Looking for {powerLabel(powerKey(eye))}. A plus cylinder is converted to minus.</p>}
      {asked && (found.length === 0 ? <p>No lens has this power in stock.</p> : (
        <div className="overflow-x-auto rounded-md border bg-card"><Table>
          <TableHeader><TableRow><TableHead>Lens</TableHead><TableHead>Power</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">In stock</TableHead></TableRow></TableHeader>
          <TableBody>{found.map((f) => <TableRow key={f.lens.id + f.key} data-testid="power-found"><TableCell>{f.lens.name}<div className="text-xs text-muted-foreground">{[f.lens.sku, f.lens.brand].filter(Boolean).join(" · ")}</div></TableCell><TableCell className="font-mono">{powerLabel(f.key)}</TableCell><TableCell className="text-right">{formatCurrency(f.lens.sellingPrice)}</TableCell><TableCell className="text-right font-medium">{f.n}</TableCell></TableRow>)}</TableBody>
        </Table></div>
      ))}
    </div>
  );
}

function LensGrid() {
  const { data, isLoading, refetch } = useFetch<{ data: Lens[] }>("/inventory/powers");
  const lenses = data?.data || [];
  const [chosen, setChosen] = useState("");
  const [edit, setEdit] = useState<ApiProduct | null>(null);
  const lens = lenses.find((l) => l.id === chosen) || lenses[0];
  const unassigned = lens ? lens.stock - powerTotal(lens.powerStock) : 0;
  const editLens = async (id: string) => setEdit(await ProductService.getProductById(id));
  const excel = () => exportToXLSX(
    lenses.flatMap((l) => Object.entries(l.powerStock).map(([k, n]) => { const p = parsePowerKey(k); return { lens: l.name, sku: l.sku, sph: p.sph, cyl: p.cyl, add: p.add ?? "", stock: n }; })),
    [["Lens", "lens"], ["SKU", "sku"], ["SPH", "sph"], ["CYL", "cyl"], ["Addition", "add"], ["Stock", "stock"]].map(([header, key]) => ({ header, key })), "lens_power_stock");

  return (
    <PageContainer title="Lens Power Stock" description="How many lenses there are of each power. Counts are for the whole shop, all branches together."
      action={<Button variant="outline" disabled={!lenses.length} onClick={excel}><Download className="mr-2 h-4 w-4" />Excel</Button>}>
      <Tabs defaultValue="grid" className="space-y-4">
        <TabsList><TabsTrigger value="grid">Power grid</TabsTrigger><TabsTrigger value="find">Find a power</TabsTrigger></TabsList>
        <TabsContent value="grid" className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex-1"><SearchPicker<Lens> id="lens-pick" value={lens?.id} selectedLabel={lens ? `${lens.name} (${powerTotal(lens.powerStock)})` : ""} placeholder="Choose a lens" icon={<Package className="h-4 w-4" />} load={async (s) => lenses.filter((l) => `${l.name} ${l.sku} ${l.brand}`.toLowerCase().includes(s.toLowerCase()))} getKey={(l) => l.id} onSelect={(l) => setChosen(l.id)} renderItem={(l) => <div className="flex flex-1 justify-between"><span>{l.name}</span><span className="text-muted-foreground">{powerTotal(l.powerStock)}</span></div>} /></div>
            <div className="sm:w-72"><SearchPicker<ApiProduct> id="lens-add" placeholder="Start counting another lens by power" load={async (s) => (await ProductService.getProducts({ search: s, limit: 40 })).filter((p) => ["LENS", "CONTACT_LENS"].includes(String(p.productType).toUpperCase()) && !p.powerStock)} emptyText="No other lens products found." getKey={(p) => p.id} onSelect={setEdit} renderItem={(p) => <span>{p.name}</span>} /></div>
          </div>
          {!lens ? <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">{isLoading ? "Loading…" : "No lens is counted by power yet. Pick one on the right to enter how many you have of each power, or enter powers on a purchase bill."}</p> : (
            <div className="space-y-3 rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-medium">{lens.name}</div><Button size="sm" variant="outline" id="lens-recount" onClick={() => editLens(lens.id)}>Change counts</Button></div>
              {unassigned > 0 && <p className="text-sm text-amber-700 dark:text-amber-400">{unassigned} more are in stock without a power. Change the counts to place them.</p>}
              <PowerGrid key={lens.id + JSON.stringify(lens.powerStock)} value={lens.powerStock} withAdd={lens.powerStockAdd} />
            </div>
          )}
        </TabsContent>
        <TabsContent value="find"><PowerSearch lenses={lenses} /></TabsContent>
      </Tabs>
      {edit && <PowerStockDialog key={edit.id} product={edit} onClose={() => setEdit(null)} onSaved={() => { setChosen(edit.id); refetch(); }} />}
    </PageContainer>
  );
}

export default function LensGridPage() {
  return <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}><LensGrid /></ProtectedRoute>;
}
