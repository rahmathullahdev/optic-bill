"use client";

import { useState } from "react";
import Link from "next/link";
import { RecordLink } from "@/components/shared/RecordLink";
import { MessageCircle, Search, X } from "lucide-react";
import { toast } from "sonner";
import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFetch } from "@/hooks/useApi";
import { useDebounce } from "@/hooks/useDebounce";
import { fetchClient } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { MESSAGE_EVENTS, MESSAGE_EVENT_KEYS, MESSAGE_STATUS, messageEventLabel, type MessageStatus } from "@/lib/messages/events";
import { whatsappLink } from "@/lib/whatsapp";

interface Row { id: string; event: string; name: string | null; phone: string | null; email: string | null; customerId: string | null; text: string; status: MessageStatus; detail?: string | null; createdAt: string; sentAt?: string | null; sentByName?: string | null; whatsapp?: string; emailStatus?: string }
const TONE: Record<MessageStatus, string> = { TO_SEND: "bg-amber-100 text-amber-800", SENT: "bg-emerald-100 text-emerald-800", FAILED: "bg-red-100 text-red-800", SENDING: "bg-blue-100 text-blue-800", DISMISSED: "bg-muted text-muted-foreground" };
const when = (v: string) => new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });
const LIMIT = 25;

/** Every message the shop made by itself: what went out, and what is waiting to be sent by hand. */
export default function MessagesPage() {
  const { user } = useAuth();
  const admin = user?.role === "ADMIN";
  const [status, setStatus] = useState("TO_SEND");
  const [event, setEvent] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  // Searched once typing stops, not on every key.
  const debouncedSearch = useDebounce(search, 300);
  const query = new URLSearchParams({ page: String(page), limit: String(LIMIT), ...(status === "ALL" ? {} : { status }), ...(event === "ALL" ? {} : { event }), ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}) });
  const { data, isLoading, refetch } = useFetch<{ data: Row[]; meta: { total: number; pageCount: number } }>(`/messages?${query}`, { instant: true });
  const events = [...MESSAGE_EVENT_KEYS.filter((e) => admin || MESSAGE_EVENTS[e].to !== "OWNER"), "BIRTHDAY_OFFER"];
  const rows = data?.data || [];
  const pages = data?.meta.pageCount || 1;

  const mark = async (row: Row, next: "SENT" | "DISMISSED") => {
    try { await fetchClient(`/messages/${row.id}`, { method: "PATCH", data: { status: next } }); refetch(); } catch (e: any) { toast.error(e?.data?.message || e?.message || "Could not update the message"); }
  };
  const open = (row: Row) => {
    const link = whatsappLink(row.phone, row.text);
    if (!link) return;
    window.open(link, "_blank", "noopener");
    if (row.status !== "SENT") mark(row, "SENT");
  };

  return (
    <PageContainer title="Messages" description="Messages made for customers and the owner. Those waiting here open in WhatsApp with one click." action={admin ? <Link href="/settings" className="text-sm text-primary underline">Choose messages in Settings</Link> : undefined}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["TO_SEND", "FAILED", "SENT", "DISMISSED", "ALL"] as const).map((s) => <Button key={s} size="sm" variant={status === s ? "default" : "outline"} onClick={() => { setStatus(s); setPage(0); }}>{s === "ALL" ? "All" : MESSAGE_STATUS[s]}</Button>)}
        <Select value={event} onValueChange={(v) => { setEvent(v || "ALL"); setPage(0); }}>
          <SelectTrigger id="message-event" className="w-48"><SelectValue>{event === "ALL" ? "Every message" : messageEventLabel(event)}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="ALL">Every message</SelectItem>{events.map((e) => <SelectItem key={e} value={e}>{messageEventLabel(e)}</SelectItem>)}</SelectContent>
        </Select>
        <div className="relative w-full sm:ml-auto sm:w-64"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Search name, mobile or text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} /></div>
      </div>
      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row" data-testid="message-row">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{messageEventLabel(row.event)}</span>
                <Badge className={TONE[row.status]}>{MESSAGE_STATUS[row.status] || row.status}</Badge>
                <span className="text-muted-foreground">{when(row.createdAt)}</span>
              </div>
              <p className="text-sm text-muted-foreground">{row.customerId ? <RecordLink href={`/customers/${row.customerId}`} className="text-foreground hover:underline">{row.name}</RecordLink> : row.name} {[row.phone, row.email].filter(Boolean).join(" · ")}</p>
              <p className="whitespace-pre-wrap break-words text-sm">{row.text}</p>
              {row.status === "FAILED" && row.detail && <p className="break-words text-sm text-destructive">{row.detail}</p>}
              {row.status === "SENT" && <p className="text-xs text-muted-foreground">{row.sentByName ? `Sent by ${row.sentByName}` : `Sent by ${[row.whatsapp === "sent" && "WhatsApp", row.emailStatus === "sent" && "email"].filter(Boolean).join(" and ")}`}</p>}
            </div>
            <div className="flex shrink-0 items-start gap-2">
              {row.phone && <Button size="sm" variant={row.status === "SENT" ? "outline" : "default"} onClick={() => open(row)}><MessageCircle className="mr-1.5 h-4 w-4" />{row.status === "SENT" ? "Send again" : "WhatsApp"}</Button>}
              {(row.status === "TO_SEND" || row.status === "FAILED") && <Button size="sm" variant="ghost" aria-label="Not needed" title="Not needed" onClick={() => mark(row, "DISMISSED")}><X className="h-4 w-4" /></Button>}
            </div>
          </div>
        ))}
        {!rows.length && <div className="rounded-lg border p-10 text-center text-sm text-muted-foreground">{isLoading ? "Loading…" : status === "TO_SEND" ? "Nothing is waiting to be sent." : "No messages here."}</div>}
      </div>
      {pages > 1 && <div className="mt-4 flex items-center justify-end gap-2 text-sm"><Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>Page {page + 1} of {pages}<Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>}
    </PageContainer>
  );
}
