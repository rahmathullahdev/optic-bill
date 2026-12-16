import { History } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { powerSnapshotLines } from "@/lib/prescriptions/power";
import type { ApiInvoice, InvoiceEditEntry } from "@/types/order";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** What an item edit changed, one line per product. */
function itemChanges(entry: InvoiceEditEntry): string[] {
  const before = new Map(entry.before.items.map((i) => [i.productId, i]));
  const after = new Map(entry.after.items.map((i) => [i.productId, i]));
  const out: string[] = [];
  after.forEach((item, id) => {
    const old = before.get(id);
    if (!old) out.push(`Added ${item.name} × ${item.quantity}`);
    else if (old.quantity !== item.quantity) out.push(`${item.name}: quantity ${old.quantity} to ${item.quantity}`);
    else if (old.total !== item.total) out.push(`${item.name}: ${formatCurrency(old.total)} to ${formatCurrency(item.total)}`);
  });
  before.forEach((item, id) => { if (!after.has(id)) out.push(`Removed ${item.name} × ${item.quantity}`); });
  (entry.dropped || []).forEach((d) => out.push(`${d} taken off`));
  return out;
}

/** Everything changed on a bill after checkout: its items and the prescription of its lenses. */
export function OrderChangesCard({ invoice }: { invoice: ApiInvoice }) {
  const changes = [
    ...(invoice.editHistory || []).map((e) => ({
      at: e.editedAt, by: e.editedByName, reason: e.reason,
      title: `Items changed, total ${formatCurrency(e.before.grandTotal)} to ${formatCurrency(e.after.grandTotal)}`,
      lines: itemChanges(e),
    })),
    ...(invoice.prescriptionHistory || []).map((c) => ({
      at: c.changedAt, by: c.changedByName, reason: null,
      title: `Prescription ${c.from ? `changed from ${c.from.prescriptionNumber || "another"} to` : "set to"} ${c.to.prescriptionNumber || "a new one"}${c.productName ? ` for ${c.productName}` : ""}`,
      lines: [
        ...(c.from ? powerSnapshotLines(c.from.power).map((l) => `Before: ${l}`) : []),
        ...powerSnapshotLines(c.to.power).map((l) => `After: ${l}`),
      ],
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (!changes.length) return null;

  return (
    <div className="bg-card p-6 rounded-lg border border-border shadow-sm" data-testid="order-changes">
      <h2 className="text-lg font-semibold mb-2 text-foreground border-b border-border pb-2 flex items-center gap-2"><History className="h-5 w-5 text-primary" /> Edit History</h2>
      <ul className="divide-y divide-border">
        {changes.map((c, i) => (
          <li key={i} className="py-3 text-sm">
            <div className="font-medium">{c.title}</div>
            {c.lines.map((l, j) => <div key={j} className="text-muted-foreground">{l}</div>)}
            <div className="text-xs text-muted-foreground mt-1">{when(c.at)} by {c.by}{c.reason ? `: ${c.reason}` : ""}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
