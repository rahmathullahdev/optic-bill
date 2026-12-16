"use client";

import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { formatCurrency } from "@/lib/utils";
import { ReturnableLine, remainingQty } from "@/lib/returns/lines";

export type ReturnSelection = Record<string, number>; // line key -> quantity to return

interface ReturnLinesEditorProps {
  lines: ReturnableLine[];
  selection: ReturnSelection;
  onChange: (next: ReturnSelection) => void;
  /** Column label for the unit value: "Sold at" or "Bought at" */
  valueLabel: string;
}

/** Table of a bill's lines with a quantity-to-return input per line. Shared by sales and purchase returns. */
export function ReturnLinesEditor({ lines, selection, onChange, valueLabel }: ReturnLinesEditorProps) {
  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground p-4 text-center border border-dashed rounded-md">This bill has no items that can be returned.</p>;
  }

  const setQty = (line: ReturnableLine, qty: number) => {
    const next = { ...selection };
    const max = remainingQty(line);
    const clamped = Math.min(max, Math.max(0, Math.floor(qty) || 0));
    if (clamped <= 0) delete next[line.key];
    else next[line.key] = clamped;
    onChange(next);
  };

  return (
    <div className="rounded-lg border border-border overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left w-8" />
            <th className="px-3 py-2 text-left">Item</th>
            <th className="px-3 py-2 text-right">{valueLabel}</th>
            <th className="px-3 py-2 text-right">Qty</th>
            <th className="px-3 py-2 text-right">Returnable</th>
            <th className="px-3 py-2 text-right w-24">Return</th>
            <th className="px-3 py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {lines.map((line) => {
            const remaining = remainingQty(line);
            const qty = selection[line.key] || 0;
            const checked = qty > 0;
            return (
              <tr key={line.key} className={remaining === 0 ? "opacity-50" : ""} data-testid="return-line">
                <td className="px-3 py-2">
                  <Checkbox
                    checked={checked}
                    disabled={remaining === 0}
                    aria-label={`Return ${line.productName}`}
                    onCheckedChange={(v) => setQty(line, v ? remaining : 0)}
                  />
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium">{line.productName}</div>
                  {line.sku && <div className="text-xs text-muted-foreground">{line.sku}</div>}
                </td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(line.unitValue)}</td>
                <td className="px-3 py-2 text-right">{line.originalQty}</td>
                <td className="px-3 py-2 text-right">
                  {remaining}
                  {line.returnedQty > 0 && <span className="text-xs text-muted-foreground"> ({line.returnedQty} returned)</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  <Input
                    type="number"
                    min={0}
                    max={remaining}
                    disabled={remaining === 0}
                    aria-label={`Quantity to return for ${line.productName}`}
                    className="h-8 text-right"
                    value={qty || ""}
                    placeholder="0"
                    onChange={(e) => setQty(line, parseInt(e.target.value, 10))}
                  />
                </td>
                <td className="px-3 py-2 text-right font-mono">{formatCurrency(qty * line.unitValue)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
