"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { toast } from "sonner";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { StockPagination } from "@/components/inventory/StockPagination";
import { TransferDialog } from "@/components/inventory/TransferDialog";
import { TransferForm } from "@/components/inventory/TransferForm";
import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFetch } from "@/hooks/useApi";
import { useBranches } from "@/hooks/useBranches";
import { useDebounce } from "@/hooks/useDebounce";
import { fetchClient } from "@/lib/api-client";
import { TRANSFER_STATUS, transferQuantity, type StockTransfer } from "@/lib/inventory/transfers";
import { formatCurrency } from "@/lib/utils";

const TABS = ["new", "pending", "history"];

function TransferList({ pending, initialSearch = "", onOpen }: { pending?: boolean; initialSearch?: string; onOpen: (t: StockTransfer) => void }) {
  const [search, setSearch] = useState(initialSearch);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [busy, setBusy] = useState("");
  const q = new URLSearchParams();
  const term = useDebounce(search, 300);
  if (pending) q.set("status", "PENDING");
  if (term.trim()) q.set("search", term.trim());
  if (from) { q.set("startDate", from); q.set("endDate", to || new Date().toLocaleDateString("en-CA")); }
  const { data, isLoading, error, refetch } = useFetch<{ data: StockTransfer[] }>(`/inventory/transfers?${q}`, { instant: true });
  const all = data?.data || [];
  const pages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.min(page, pages);

  const close = async (t: StockTransfer, action: "receive" | "cancel") => {
    if (action === "cancel" && !window.confirm(`Cancel ${t.transferNumber}? The goods go back to ${t.fromBranchName}.`)) return;
    setBusy(t.id);
    try {
      await fetchClient(`/inventory/transfers/${encodeURIComponent(t.id)}`, { method: "PUT", data: { action } });
      toast.success(action === "receive" ? `${transferQuantity(t)} pieces added at ${t.toBranchName}` : `${t.transferNumber} cancelled`);
    } catch (e: any) {
      toast.error(e?.message || "Could not update this transfer");
    }
    await refetch();
    setBusy("");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search transfers" className="pl-9" placeholder="Number, branch, product or barcode" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
        {!pending && <><Input type="date" aria-label="From date" className="w-40" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /><span className="text-sm text-muted-foreground">to</span><Input type="date" aria-label="To date" className="w-40" value={to} min={from} disabled={!from} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></>}
      </div>
      {error ? <p className="text-destructive">Could not load transfers. Reload the page.</p> : (
        <div className="rounded-md border bg-card overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Transfer</TableHead><TableHead>Date</TableHead><TableHead>From</TableHead><TableHead>To</TableHead><TableHead className="text-right">Pieces</TableHead><TableHead className="text-right">Bill total</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {all.length === 0 ? <TableRow><TableCell colSpan={8} className="h-24 text-center text-muted-foreground">{isLoading ? "Loading…" : pending ? "Nothing is on its way between branches." : "No transfers found."}</TableCell></TableRow> : all.slice((current - 1) * size, current * size).map((t) => (
                <TableRow key={t.id} data-testid="transfer">
                  <TableCell><button type="button" className="font-medium text-primary hover:underline" onClick={() => onOpen(t)}>{t.transferNumber}</button>{t.billNumber && <div className="text-xs text-muted-foreground">Bill {t.billNumber}</div>}</TableCell>
                  <TableCell className="whitespace-nowrap">{new Date(t.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</TableCell>
                  <TableCell>{t.fromBranchName}</TableCell><TableCell>{t.toBranchName}</TableCell>
                  <TableCell className="text-right">{transferQuantity(t)}</TableCell>
                  <TableCell className="text-right">{t.billNumber ? formatCurrency(t.totalAmount || 0) : "—"}</TableCell>
                  <TableCell><Badge variant={t.status === "RECEIVED" ? "default" : "secondary"}>{TRANSFER_STATUS[t.status]}</Badge></TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {t.status === "PENDING" ? <><Button size="sm" disabled={busy === t.id} onClick={() => close(t, "receive")}>Receive</Button><Button size="sm" variant="ghost" disabled={busy === t.id} onClick={() => close(t, "cancel")}>Cancel</Button></> : <Button size="sm" variant="ghost" onClick={() => onOpen(t)}>View</Button>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <StockPagination currentPage={current} totalPages={pages} pageSize={size} totalItems={all.length} onPageChange={setPage} onPageSizeChange={(s) => { setSize(s); setPage(1); }} />
        </div>
      )}
    </div>
  );
}

function Transfers() {
  const params = useSearchParams();
  const asked = params.get("tab") || "";
  const [tab, setTab] = useState(TABS.includes(asked) ? asked : "new");
  const [open, setOpen] = useState<StockTransfer | null>(null);
  const { several, isLoading } = useBranches();
  return (
    <PageContainer title="Stock Transfers" description="Send goods from one branch to another. They count at the new branch once it receives them.">
      {isLoading ? <p className="text-muted-foreground">Loading…</p> : !several ? (
        <div className="rounded-lg border bg-card p-6 text-sm">
          <p className="font-medium">Transfers need at least two branches.</p>
          <p className="mt-1 text-muted-foreground">Add your shops under Branches. The first one you add keeps all the stock you have now.</p>
          <Button className="mt-4" asChild><Link href="/settings/locations">Add branches</Link></Button>
        </div>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="space-y-4">
          <TabsList><TabsTrigger value="new">New transfer</TabsTrigger><TabsTrigger value="pending">To receive</TabsTrigger><TabsTrigger value="history">History</TabsTrigger></TabsList>
          <TabsContent value="new"><TransferForm onSent={(t) => { setTab("pending"); setOpen(t); }} /></TabsContent>
          <TabsContent value="pending"><TransferList pending onOpen={setOpen} /></TabsContent>
          <TabsContent value="history"><TransferList initialSearch={params.get("search") || ""} onOpen={setOpen} /></TabsContent>
        </Tabs>
      )}
      <TransferDialog transfer={open} onClose={() => setOpen(null)} />
    </PageContainer>
  );
}

export default function StockTransfersPage() {
  return <ProtectedRoute allowedRoles={["ADMIN", "OPTOMETRIST"]}><Suspense><Transfers /></Suspense></ProtectedRoute>;
}
