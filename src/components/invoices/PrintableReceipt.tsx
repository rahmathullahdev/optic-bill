import { forwardRef } from "react";
import { ApiCustomer } from "@/types/customer";
import { isOrder } from "@/lib/invoices/stage";
import { formatMoney } from "@/lib/billing";
import { powerSnapshotLines, type RxPowerSnapshot } from "@/lib/prescriptions/power";
import { printLayoutOf } from "@/lib/settings/print-layout";

interface ReceiptItem {
  id?: string | number;
  productName?: string;
  name?: string;
  unitPrice?: number;
  sellingPrice?: number;
  quantity: number;
  total?: number;
  subtotal?: number;
  product?: { name: string; sellingPrice: number };
  rxPower?: RxPowerSnapshot | null;
  details?: string[];
}

interface ReceiptInvoice {
  invoiceNumber?: string;
  saleStage?: string | null;
  invoiceDate?: string;
  createdAt?: string;
  date?: string;
  customerName?: string;
  paymentStatus?: string;
  lines?: ReceiptItem[];
  items?: ReceiptItem[];
  // Legacy field names from older callers.
  subtotal?: number;
  gstTotal?: number;
  discountTotal?: number;
  amountPaid?: number;
  // Field names written by the checkout route, which this component also renders.
  grossAmount?: number;
  discountAmount?: number;
  taxTotal?: number;
  finalAmount?: number;
  grandTotal?: number;
  paidAmount?: number;
  status?: string;
  payments?: Array<{ method?: string; paymentMethod?: string }>;
}

export interface PrintableReceiptProps {
  invoice: ReceiptInvoice;
  customer?: ApiCustomer | null;
  lineItems?: ReceiptItem[];
  settings?: any;
}

export const PrintableReceipt = forwardRef<HTMLDivElement, PrintableReceiptProps>(
  ({ invoice, customer, lineItems, settings }, ref) => {
    const itemsToRender: ReceiptItem[] = lineItems || invoice.items || invoice.lines || [];

    // Invoice amounts arrive in paise. This used to render them straight through
    // toFixed(2), so a 1234.50 invoice printed as 123450.00.
    const fmt = (n: number | undefined | null) => formatMoney(Number(n || 0));

    const subtotal = invoice.subtotal || invoice.grossAmount || 0;
    const gstTotal = invoice.gstTotal || invoice.taxTotal || 0;
    const discountTotal = invoice.discountTotal || invoice.discountAmount || 0;
    const grandTotal = invoice.grandTotal || invoice.finalAmount || 0;
    const amountPaid = invoice.paidAmount || invoice.amountPaid || 0;
    const balanceDue = grandTotal - amountPaid;

    const show = printLayoutOf(settings).receipt;
    const payments = show.method ? invoice.payments || [] : [];
    
    const printerSize = settings?.printerSize || "80mm";
    const is58mm = printerSize === "58mm";
    const baseFontSize = is58mm ? "9px" : "11px";
    const headerFontSize = is58mm ? "12px" : "14px";
    const smallFontSize = is58mm ? "7px" : "9px";

    return (
      <div
        ref={ref}
        className="hidden print:block bg-white text-black font-mono mx-auto box-border"
        style={{ color: "#000", fontSize: baseFontSize, lineHeight: "1.4", width: printerSize, maxWidth: printerSize }}
      >
        {/* ── Header ── */}
        <div style={{ textAlign: "center", borderBottom: "1px dashed #000", paddingBottom: "8px", marginBottom: "8px" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, printed as is */}
          {show.logo && settings?.logo && <img src={settings.logo} alt="" style={{ maxHeight: "48px", maxWidth: "70%", margin: "0 auto 4px", display: "block", objectFit: "contain" }} />}
          <div style={{ fontSize: headerFontSize, fontWeight: "bold", textTransform: "uppercase", marginBottom: "2px" }}>
            {settings?.businessName || ""}
          </div>
          <div>{show.address ? settings?.address || "" : ""}</div>
          <div>{settings?.phone ? `Ph: ${settings.phone}` : ""}</div>
          <div>{settings?.gstNumber ? `GSTIN: ${settings.gstNumber}` : ""}</div>
          {show.title && !isOrder(invoice) && <div style={{ fontWeight: "bold", marginTop: "4px" }}>{show.title}</div>}
        </div>

        {/* ── Invoice Info ── */}
        <div style={{ borderBottom: "1px dashed #000", paddingBottom: "8px", marginBottom: "8px" }}>
          {[
            [isOrder(invoice) ? "Order #:" : "Receipt #:", invoice.invoiceNumber],
            ["Date:", new Date(invoice.invoiceDate || invoice.createdAt || invoice.date || Date.now()).toLocaleString()],
            ["Customer:", customer?.fullName || invoice.customerName || "Walk-in"],
            ["Status:", (invoice.status || invoice.paymentStatus || "").toUpperCase()],
          ].map(([label, value]) => (
            <div key={label as string} style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
              <span style={{ fontWeight: "bold", whiteSpace: "nowrap" }}>{label}</span>
              <span style={{ textAlign: "right" }}>{value}</span>
            </div>
          ))}
        </div>

        {/* ── Items Table ── */}
        <div style={{ borderBottom: "1px dashed #000", paddingBottom: "8px", marginBottom: "8px" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: "55%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "33%" }} />
            </colgroup>
            <thead>
              <tr style={{ borderBottom: "1px solid #000" }}>
                <th style={{ textAlign: "left", padding: "2px 4px 2px 0", fontWeight: "bold" }}>Item</th>
                <th style={{ textAlign: "right", padding: "2px 4px", fontWeight: "bold" }}>Qty</th>
                <th style={{ textAlign: "right", padding: "2px 0 2px 4px", fontWeight: "bold" }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {itemsToRender.map((item, idx) => {
                const hasProduct = !!item.product;
                const name = hasProduct ? item.product!.name : (item.productName || item.name || "—");
                const price = hasProduct ? item.product!.sellingPrice : (item.unitPrice || item.sellingPrice || 0);
                const qty = item.quantity || 0;
                const total = hasProduct ? price * qty : (item.total || item.subtotal || price * qty || 0);
                return (
                  <tr key={item.id ?? idx}>
                    <td style={{ padding: "4px 4px 4px 0", verticalAlign: "top" }}>
                      <div style={{ fontWeight: "500", wordBreak: "break-word" }}>{name}</div>
                      <div style={{ fontSize: smallFontSize, color: "#555" }}>@ ₹{fmt(price)}</div>
                      {item.details?.map((d) => <div key={d} style={{ fontSize: smallFontSize, color: "#333" }}>{d}</div>)}
                      {show.power && item.rxPower && powerSnapshotLines(item.rxPower).map((t) => (
                        <div key={t} style={{ fontSize: smallFontSize, color: "#333" }}>{t}</div>
                      ))}
                    </td>
                    <td style={{ textAlign: "right", padding: "4px", verticalAlign: "top" }}>{qty}</td>
                    <td style={{ textAlign: "right", padding: "4px 0 4px 4px", verticalAlign: "top", fontWeight: "500" }}>
                      ₹{fmt(total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ── Totals ── */}
        <div style={{ borderBottom: "1px dashed #000", paddingBottom: "8px", marginBottom: "8px" }}>
          {[
            ["Subtotal:", `₹${fmt(subtotal)}`],
            ...(discountTotal > 0 ? [["Discount:", `-₹${fmt(discountTotal)}`]] : []),
            ...(show.gst ? [["Tax (GST):", `₹${fmt(gstTotal)}`]] : []),
          ].map(([label, value]) => (
            <div key={label as string} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{label}</span>
              <span>{value}</span>
            </div>
          ))}

          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", fontSize: "13px", borderTop: "1px solid #000", marginTop: "4px", paddingTop: "4px" }}>
            <span>TOTAL:</span>
            <span>₹{fmt(grandTotal)}</span>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "2px" }}>
            <span>AMOUNT PAID:</span>
            <span>₹{fmt(amountPaid)}</span>
          </div>

          {payments.length > 0 && (
            <div style={{ fontSize: smallFontSize, color: "#666", textAlign: "right" }}>
              via {payments.map(p => p.method || p.paymentMethod || "").join(", ")}
            </div>
          )}

          {balanceDue > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", fontSize: "13px", marginTop: "4px" }}>
              <span>BALANCE DUE:</span>
              <span>₹{fmt(balanceDue)}</span>
            </div>
          )}
        </div>

        {/* ── Footer ── */}
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: "bold", textTransform: "uppercase", marginBottom: "4px" }}>
            {show.thanks}
          </div>
          <div style={{ fontSize: smallFontSize, color: "#666", whiteSpace: "pre-line" }}>
            {settings?.invoiceTerms || "Please retain this receipt for your records.\nReturns accepted within 15 days."}
          </div>
        </div>

        <style dangerouslySetInnerHTML={{__html: `
            @media print {
              @page {
                margin: 0;
                size: ${printerSize} auto;
              }
              body {
                margin: 0;
                padding: 0;
                width: ${printerSize};
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
          }
        `}} />
      </div>
    );
  }
);

PrintableReceipt.displayName = "PrintableReceipt";
