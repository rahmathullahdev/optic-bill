import { forwardRef } from "react";
import Barcode from "react-barcode";
import { DEFAULT_BARCODE_LABEL } from "@/lib/settings/shop";
import { formatCurrency } from "@/lib/utils";
import type { ApiSettings } from "@/services/settings.service";

export interface LabelItem { id: string; code: string; name: string; sellingPrice: number; mrp: number }

export const labelOptions = (settings?: ApiSettings | null) => ({ ...DEFAULT_BARCODE_LABEL, ...(settings?.barcodeLabel || {}) });
export const labelPageStyle = (label: ReturnType<typeof labelOptions>) => (label.paper === "ROLL" ? `@page { size: ${label.widthMm}mm ${label.heightMm}mm; margin: 0; }` : "@page { size: A4; margin: 8mm; }");

/** A printable sheet or roll of barcode stickers, in the size set under Settings. */
export const BarcodeLabels = forwardRef<HTMLDivElement, { items: LabelItem[]; settings?: ApiSettings | null }>(({ items, settings }, ref) => {
  const label = labelOptions(settings);
  return (
    <div ref={ref} className={`bg-white text-black ${label.paper === "ROLL" ? "" : "flex flex-wrap gap-[2mm]"}`}>
      {items.map((b) => {
        const price = label.price === "NONE" ? 0 : label.price === "SELLING" ? b.sellingPrice : b.mrp || b.sellingPrice;
        const textLines = [label.showShop, label.showName, price > 0].filter(Boolean).length;
        // Bars are drawn to the height left for them, so a short label does not squeeze their width.
        const boxMm = label.heightMm - 2 - textLines * 3.2;
        const barHeight = Math.max(10, Math.round(boxMm * 3.78) - 16);
        return (
          <div key={b.id} data-testid="barcode-label" className="flex flex-col items-center justify-center overflow-hidden outline-dashed outline-1 outline-gray-300 print:outline-none" style={{ width: `${label.widthMm}mm`, height: `${label.heightMm}mm`, padding: "1mm", breakInside: "avoid", breakAfter: label.paper === "ROLL" ? "page" : undefined }}>
            {label.showShop && <span className="w-full truncate text-center text-[8px] font-bold uppercase leading-[3mm]">{settings?.businessName}</span>}
            <div className="flex w-full justify-center [&>svg]:h-full [&>svg]:max-w-full" style={{ height: `${boxMm}mm` }}>
              <Barcode value={b.code} format="CODE128" width={1.5} height={barHeight} fontSize={11} margin={0} background="#ffffff" lineColor="#000000" />
            </div>
            {label.showName && <span className="w-full truncate text-center text-[8px] font-semibold leading-[3mm]">{b.name}</span>}
            {price > 0 && <span className="text-[8px] leading-[3mm]">{label.price === "MRP" ? "MRP " : ""}{formatCurrency(price)}</span>}
          </div>
        );
      })}
    </div>
  );
});
BarcodeLabels.displayName = "BarcodeLabels";
