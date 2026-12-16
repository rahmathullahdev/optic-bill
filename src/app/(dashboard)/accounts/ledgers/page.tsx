"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Merge, Pencil, Plus, Search, Split, Trash2 } from "lucide-react";
import { LedgerDialog } from "@/components/accounts/LedgerDialog";
import { LedgerPicker } from "@/components/accounts/LedgerPicker";
import { PaymentLedgers } from "@/components/accounts/PaymentLedgers";
import { PageContainer } from "@/components/layout/PageContainer";
import { StockPagination } from "@/components/inventory/StockPagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLedgers, type LedgerWithBalance } from "@/hooks/useLedgers";
import { LEDGER_TYPES, canMerge, drCr, natureOf, type LedgerType } from "@/lib/accounts/groups";
import { fetchClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/utils";

export default function LedgersPage() {
  const { ledgers, isLoading, error, refetch } = useLedgers();
  const [search, setSearch] = useState("");
  const [type, setType] = useState<"all" | "groups" | LedgerType>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [editing, setEditing] = useState<LedgerWithBalance | "new" | null>(null);
  const [merging, setMerging] = useState<LedgerWithBalance | null>(null);
  const [mergeTo, setMergeTo] = useState("");

  const q = search.trim().toLowerCase();
  const name = (id?: string | null) => ledgers.find((l) => l.id === id)?.name;
  const rows = ledgers
    .filter((l) => type === "all" || (type === "groups" ? l.isGroup : l.type === type))
    .filter((l) => !q || [l.name, l.printCode, l.notes].some((t) => t?.toLowerCase().includes(q)));
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, totalPages);
  const typeLabel = type === "all" ? "All types" : type === "groups" ? "Groups only" : LEDGER_TYPES[type].label;

  const run = async (action: () => Promise<unknown>, done: string) => {
    try { await action(); toast.success(done); refetch(); return true; } catch (err: any) { toast.error(err?.data?.message || err?.message || "That did not work"); return false; }
  };
  const remove = (l: LedgerWithBalance) => window.confirm(`Delete the ledger ${l.name}?`) && run(() => fetchClient(`/accounts/ledgers/${l.id}`, { method: "DELETE" }), `${l.name} deleted`);
  const merge = async () => {
    if (merging && (await run(() => fetchClient("/accounts/merge", { method: "POST", data: { fromId: merging.id, toId: mergeTo } }), `${merging.name} merged into ${name(mergeTo)}`))) { setMerging(null); setMergeTo(""); }
  };

  return (
    <PageContainer title="Ledgers" description="Every account of the shop with its balance today. Bills, payments and expenses post here by themselves."
      action={<Button id="ledger-new" onClick={() => setEditing("new")}><Plus className="mr-2 h-4 w-4" />New Ledger</Button>}>
      <PaymentLedgers ledgers={ledgers} onChanged={refetch} />
      <div className="flex flex-wrap items-center gap-2 my-4">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="ledger-search" className="pl-8" placeholder="Name, print code or notes" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select value={type} onValueChange={(v) => { setType((v as LedgerType) || "all"); setPage(1); }}>
          <SelectTrigger id="ledger-filter" className="w-60"><SelectValue>{typeLabel}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem><SelectItem value="groups">Groups only</SelectItem>
            {(Object.keys(LEDGER_TYPES) as LedgerType[]).map((t) => <SelectItem key={t} value={t}>{LEDGER_TYPES[t].label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="rounded-md border bg-card overflow-x-auto">
        <Table>
          <TableHeader><TableRow><TableHead>Ledger</TableHead><TableHead>Type</TableHead><TableHead>Group</TableHead><TableHead className="text-right">Balance</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {isLoading || error || !rows.length ? (
              <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">{error ? "Could not load the ledgers. Reload the page to try again." : isLoading ? "Loading ledgers…" : "No ledgers found."}</TableCell></TableRow>
            ) : rows.slice((current - 1) * pageSize, current * pageSize).map((l) => (
              <TableRow key={l.id} data-testid="ledger-row">
                <TableCell>
                  <Link className="font-medium hover:underline" href={`/accounts/statement?ledgerId=${encodeURIComponent(l.mergedInto || l.id)}`}>{l.name}</Link>
                  {l.isGroup && <Badge variant="secondary" className="ml-2">Group</Badge>}
                  <div className="text-xs text-muted-foreground">{l.mergedInto ? `Merged into ${name(l.mergedInto)}` : [l.printCode, l.notes].filter(Boolean).join(" · ")}</div>
                </TableCell>
                <TableCell>{LEDGER_TYPES[l.type].label}</TableCell>
                <TableCell>{name(l.parentId) || "—"}</TableCell>
                <TableCell className="text-right whitespace-nowrap">{formatCurrency(Math.abs(l.balance))} <span className="text-xs text-muted-foreground">{drCr(l.balance)}</span></TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {l.mergedInto && <Button variant="ghost" size="icon" className="h-8 w-8" title="Undo merge" onClick={() => run(() => fetchClient(`/accounts/merge?fromId=${encodeURIComponent(l.id)}`, { method: "DELETE" }), `${l.name} is separate again`)}><Split className="h-4 w-4" /></Button>}
                  {canMerge(l) && <Button variant="ghost" size="icon" className="h-8 w-8" title="Merge into another ledger" onClick={() => { setMerging(l); setMergeTo(""); }}><Merge className="h-4 w-4" /></Button>}
                  {l.own && <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit" onClick={() => setEditing(l)}><Pencil className="h-4 w-4" /></Button>}
                  {l.own && <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="Delete" onClick={() => remove(l)}><Trash2 className="h-4 w-4" /></Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <StockPagination currentPage={current} totalPages={totalPages} pageSize={pageSize} totalItems={rows.length} onPageChange={setPage} onPageSizeChange={(s) => { setPageSize(s); setPage(1); }} />
      </div>

      {editing && <LedgerDialog key={editing === "new" ? "new" : editing.id} ledger={editing === "new" ? null : editing} groups={ledgers.filter((l) => l.isGroup)} onClose={() => setEditing(null)} onSaved={refetch} />}
      <Dialog open={!!merging} onOpenChange={(open) => { if (!open) setMerging(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Merge {merging?.name}</DialogTitle><DialogDescription>Its entries will show under the ledger you choose, in every report. You can undo this later.</DialogDescription></DialogHeader>
          {merging && <LedgerPicker id="merge-to" ledgers={ledgers.filter((l) => l.id !== merging.id && !l.isGroup && !l.mergedInto && natureOf(l) === natureOf(merging) && !["DEBTOR", "CREDITOR", "STOCK"].includes(l.type))} value={mergeTo} onChange={setMergeTo} placeholder="Merge into…" />}
          <DialogFooter><Button variant="outline" onClick={() => setMerging(null)}>Cancel</Button><Button id="merge-save" disabled={!mergeTo} onClick={merge}>Merge</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
