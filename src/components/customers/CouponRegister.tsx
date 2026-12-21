"use client";

import { useMemo, useState } from "react";
import { RecordLink } from "@/components/shared/RecordLink";
import { Download, Edit2, MessageCircle, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StockPagination } from "@/components/inventory/StockPagination";
import { exportToXLSX } from "@/lib/export";
import { formatCurrency } from "@/lib/utils";
import { whatsappLink } from "@/lib/whatsapp";
import { Offer } from "@/types/offer";

const STATES = { all: "All coupons", open: "Can be used", used: "Used", expired: "Expired", off: "Switched off" } as const;
type State = keyof typeof STATES;

const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "");
const worth = (o: Offer) => (o.type === "FLAT_AMOUNT" ? formatCurrency(o.value) : `${o.value}%`);
const originOf = (o: Offer) => (o.source === "BIRTHDAY" ? "Birthday" : o.source === "BULK" ? "Generated" : "Manual");

/** Used up comes before expired: a used coupon is finished business whatever its date. */
function stateOf(o: Offer): Exclude<State, "all"> {
  if (o.maxUses && (o.usedCount || 0) >= o.maxUses) return "used";
  if (o.endDate && new Date(`${o.endDate.slice(0, 10)}T23:59:59`) < new Date()) return "expired";
  return o.isActive === false ? "off" : "open";
}

/** Every coupon issued, who it is for and which bill used it. */
export function CouponRegister({ coupons, shopName, onEdit, onDelete }: { coupons: Offer[]; shopName?: string; onEdit: (o: Offer) => void; onDelete: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [state, setState] = useState<State>("all");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons
      .filter((o) => state === "all" || stateOf(o) === state)
      .filter((o) => !q || [o.code, o.name, o.customerPhone, ...(o.orders || []).map((b) => b.invoiceNumber)].some((v) => String(v || "").toLowerCase().includes(q)))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }, [coupons, search, state]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);

  const exportExcel = () => exportToXLSX(
    rows.map((o) => ({
      origin: originOf(o), name: o.name, code: o.code, value: worth(o), mobile: o.customerPhone || "Anyone", min: (o.minOrderValue || 0) / 100,
      created: day(o.createdAt), expiry: day(o.endDate), used: (o.orders || []).map((b) => day(b.date)).join(", "),
      orders: (o.orders || []).map((b) => b.invoiceNumber).join(", "), usage: `${o.usedCount || 0}${o.maxUses ? ` of ${o.maxUses}` : ""}`, status: STATES[stateOf(o)],
    })),
    [
      { header: "Type", key: "origin" }, { header: "Name", key: "name" }, { header: "Code", key: "code" }, { header: "Value", key: "value" }, { header: "Mobile", key: "mobile" },
      { header: "Min sales value", key: "min" }, { header: "Created", key: "created" }, { header: "Expiry", key: "expiry" }, { header: "Used on", key: "used" },
      { header: "Order No", key: "orders" }, { header: "Usage", key: "usage" }, { header: "Status", key: "status" },
    ],
    "coupons",
  );

  const send = (o: Offer) => {
    const text = o.message || [
      "Dear Customer,", `Use coupon ${o.code} at ${shopName || "our store"} and get ${worth(o)} off${o.minOrderValue ? ` on a bill of ${formatCurrency(o.minOrderValue)} or more` : ""}.`,
      o.endDate ? `Valid until ${day(o.endDate)}.` : "",
    ].filter(Boolean).join("\n");
    const link = whatsappLink(o.customerPhone, text);
    if (link) window.open(link, "_blank", "noopener");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="coupon-search" className="pl-8" placeholder="Code, name, mobile or order number" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select value={state} onValueChange={(v) => { setState((v as State) || "all"); setPage(1); }}>
          <SelectTrigger className="w-[160px]"><SelectValue>{STATES[state]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(STATES).map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Button variant="outline" onClick={exportExcel} disabled={!rows.length}><Download className="mr-2 h-4 w-4" />Excel</Button>
        <span className="ml-auto text-sm text-muted-foreground">{rows.length} coupon{rows.length === 1 ? "" : "s"}</span>
      </div>
      <div className="rounded-md border bg-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>{["Coupon", "Value", "For", "Min bill", "Created", "Expiry", "Used on bill", "Status", ""].map((h, i) => <TableHead key={i}>{h}</TableHead>)}</TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice((current - 1) * size, current * size).map((o) => {
              const s = stateOf(o);
              return (
                <TableRow key={o.id} data-testid="coupon-row">
                  <TableCell><div className="font-mono font-medium">{o.code}</div><div className="text-xs text-muted-foreground">{o.name} · {originOf(o)}</div></TableCell>
                  <TableCell className="font-medium">{worth(o)}</TableCell>
                  <TableCell className="text-muted-foreground">{o.customerPhone || "Anyone"}</TableCell>
                  <TableCell className="text-muted-foreground">{o.minOrderValue ? formatCurrency(o.minOrderValue) : "—"}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{day(o.createdAt)}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-nowrap">{day(o.endDate) || "Never"}</TableCell>
                  <TableCell>
                    {(o.orders || []).length ? o.orders!.map((b) => <div key={b.id} className="whitespace-nowrap"><RecordLink href={`/orders/${b.id}`} className="font-mono text-sm text-primary hover:underline">{b.invoiceNumber}</RecordLink> <span className="text-xs text-muted-foreground">{day(b.date)}</span></div>) : <span className="text-muted-foreground">Not used</span>}
                  </TableCell>
                  <TableCell><Badge variant={s === "open" ? "default" : "secondary"}>{STATES[s]}</Badge></TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      {o.customerPhone && s === "open" && <Button size="icon" variant="ghost" title="Send on WhatsApp" onClick={() => send(o)}><MessageCircle className="h-4 w-4" /></Button>}
                      <Button size="icon" variant="ghost" title="Edit" onClick={() => onEdit(o)}><Edit2 className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" title="Delete" className="text-destructive" onClick={() => onDelete(o.id)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {!rows.length && <TableRow><TableCell colSpan={9} className="h-24 text-center text-muted-foreground">No coupons match.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      {rows.length > size && <StockPagination currentPage={current} totalPages={pages} pageSize={size} totalItems={rows.length} onPageChange={setPage} onPageSizeChange={(n) => { setSize(n); setPage(1); }} />}
    </div>
  );
}
