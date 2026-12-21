"use client";

import { useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { Download, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { exportToXLSX } from "@/lib/export";

interface DndRow { key: string; customerId: string | null; name: string | null; phone: string; addedAt: string | null; addedBy: string | null }

const when = (v: string | null) => (v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

/** Numbers that must not get marketing messages. */
export default function DndPage() {
  const { user } = useAuth();
  const { data, isLoading, refetch } = useFetch<{ data: DndRow[] }>("/customers/dnd");
  const [phone, setPhone] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const q = search.trim().toLowerCase();
  const rows = (data?.data || []).filter((r) => !q || [r.phone, r.name].some((v) => String(v || "").toLowerCase().includes(q)));

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      toast.success(await work());
      refetch();
    } catch (e: any) {
      toast.error(e?.data?.message || e?.message || "Could not update the list");
    } finally {
      setBusy(false);
    }
  };
  const add = () => run(async () => {
    const res = await fetchClient<{ data: { phone: string; customerName: string | null } }>("/customers/dnd", { method: "POST", data: { phone } });
    setPhone("");
    return `${res.data.customerName || res.data.phone} will not get marketing messages`;
  });
  const remove = (r: DndRow) => run(async () => {
    await fetchClient(`/customers/dnd?phone=${encodeURIComponent(r.phone)}`, { method: "DELETE" });
    return `${r.name || r.phone} taken off the list`;
  });

  return (
    <PageContainer title="Do Not Disturb" description="Numbers that are left out of birthday coupons and marketing. Order updates can still be sent.">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search name or mobile" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button variant="outline" disabled={!rows.length} onClick={() => exportToXLSX(rows.map((r) => ({ ...r, date: when(r.addedAt) })), [{ header: "Mobile", key: "phone" }, { header: "Customer", key: "name" }, { header: "Date", key: "date" }, { header: "Created By", key: "addedBy" }], "dnd-list")}><Download className="mr-2 h-4 w-4" />Excel</Button>
        <form className="ml-auto flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <Input id="dnd-phone" inputMode="tel" placeholder="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button id="dnd-add" type="submit" disabled={busy || !phone.trim()}><Plus className="mr-2 h-4 w-4" />Add</Button>
        </form>
      </div>
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader><TableRow>{["Mobile", "Customer", "Date", "Created by", ""].map((h, i) => <TableHead key={i}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.key} data-testid="dnd-row">
                <TableCell className="font-mono">{r.phone}</TableCell>
                <TableCell>{r.customerId ? <RecordLink href={`/customers/${r.customerId}`} className="hover:underline">{r.name}</RecordLink> : <span className="text-muted-foreground">Not a customer yet</span>}</TableCell>
                <TableCell className="text-muted-foreground">{when(r.addedAt) || "—"}</TableCell>
                <TableCell className="text-muted-foreground">{r.addedBy || "—"}</TableCell>
                <TableCell className="text-right">{user?.role === "ADMIN" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => remove(r)}>Remove</Button>}</TableCell>
              </TableRow>
            ))}
            {!rows.length && <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">{isLoading ? "Loading..." : "No numbers on the list."}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
    </PageContainer>
  );
}
