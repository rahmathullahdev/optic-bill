import { forwardRef } from "react";
import { ApiInvoice } from "@/types/order";
import { ApiCustomer } from "@/types/customer";
import { formatCurrency } from "@/lib/utils";
import { billTitle, isOrder } from "@/lib/invoices/stage";
import { InvoiceLineItem } from "../InvoiceLineItems";
import { powerSnapshotLines } from "@/lib/prescriptions/power";
import { printLayoutOf } from "@/lib/settings/print-layout";

const FONT = { SMALL: 10.5, NORMAL: 12, LARGE: 14 } as const;

export interface PrintableInvoiceProps {
  invoice: ApiInvoice;
  customer: ApiCustomer | null;
  lineItems: InvoiceLineItem[];
  settings?: any;
}

export const PrintableInvoice = forwardRef<HTMLDivElement, PrintableInvoiceProps>(
  ({ invoice, customer, lineItems, settings }, ref) => {
    const inv: any = invoice || {};
    const show = printLayoutOf(settings).invoice;
    const a5 = show.paper === "A5";
    const subtotal = Number(inv.subtotal ?? inv.grossAmount ?? inv.totalAmount ?? 0);
    const discount = Number(inv.discountTotal ?? inv.discountAmount ?? 0);
    const tax = Number(inv.taxTotal ?? inv.taxAmount ?? 0);
    const grand = Number(inv.grandTotal ?? inv.finalAmount ?? subtotal - discount + tax);
    const paid = Number(inv.amountPaid ?? inv.paidAmount ?? 0);
    const balance = Math.max(0, grand - paid);
    const customerName = customer?.fullName || inv.customerName || inv.customer?.name || "Walk-in Customer";
    const customerPhone = customer?.phone || inv.customerPhone || inv.customer?.phone;
    const date = inv.invoiceDate || inv.createdAt || new Date().toISOString();

    return (
      <div ref={ref} className={`bg-white text-black mx-auto leading-tight print:w-full print:min-h-0 ${a5 ? "w-[148mm] min-h-[210mm] p-5" : "w-[210mm] min-h-[297mm] p-8"}`} style={{ fontSize: FONT[show.size] }}>
        <style dangerouslySetInnerHTML={{ __html: `@media print{@page{size:${show.paper};margin:${a5 ? 7 : 10}mm}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}` }} />
        <div className="flex justify-between border-b pb-4 mb-4">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, printed as is */}
            {show.logo && settings?.logo && <img src={settings.logo} alt="" className="mb-2 max-h-16 max-w-48 object-contain" />}
            <h1 className="text-[2em] font-bold">{settings?.businessName || "Optical Store"}</h1>
            <p>{settings?.address || ""}</p>
            <p>{[settings?.phone, settings?.email].filter(Boolean).join(" | ")}</p>
            {settings?.gstNumber && <p className="font-semibold">GSTIN: {settings.gstNumber}</p>}
          </div>
          <div className="text-right">
            <h2 className="text-[1.6em] font-bold">{(!isOrder(inv) && show.title) || billTitle(inv)}</h2>
            <p><span className="font-semibold">{isOrder(inv) ? "Order" : "Invoice"} #:</span> {inv.invoiceNumber || inv.id}</p>
            {!isOrder(inv) && inv.orderNumber && <p><span className="font-semibold">Order #:</span> {inv.orderNumber}</p>}
            <p><span className="font-semibold">Date:</span> {new Date(date).toLocaleString("en-IN")}</p>
            <p><span className="font-semibold">Status:</span> {inv.paymentStatus || inv.status || "-"}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 mb-4 border-b pb-4">
          <div>
            <p className="font-semibold mb-1">Bill To</p>
            <p>{customerName}</p>
            {customerPhone && <p>Phone: {customerPhone}</p>}
            {show.address && customer?.address && <p>{customer.address}</p>}
          </div>
          <div className="text-right">
            {inv.deliveryDate && <p><span className="font-semibold">Delivery Date:</span> {new Date(inv.deliveryDate).toLocaleDateString("en-IN")}</p>}
            {inv.prescriptionId && <p><span className="font-semibold">Prescription:</span> #{inv.prescriptionId}</p>}
          </div>
        </div>

        <table className="w-full border-collapse mb-4">
          <thead>
            <tr className="border-b border-black">
              <th className="text-left py-2">#</th><th className="text-left py-2">Item</th>{show.hsn && <th className="text-left py-2">HSN</th>}{show.gst && <th className="text-right py-2">GST</th>}<th className="text-right py-2">Rate</th><th className="text-right py-2">Qty</th><th className="text-right py-2">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lineItems.map((item, idx) => {
              const rate = Number(item.product?.sellingPrice ?? (item as any).unitPrice ?? 0);
              const qty = Number(item.quantity || 0);
              return (
                <tr key={idx} className="border-b border-gray-200 align-top">
                  <td className="py-2">{idx + 1}</td>
                  <td className="py-2">
                    <div className="font-medium">{item.product?.name || (item as any).name}</div>
                    {show.sku && item.product?.sku && <div className="text-[0.85em] text-gray-600">{item.product.sku}</div>}
                    {item.details?.map((d) => <div key={d} className="text-[0.85em] text-gray-700">{d}</div>)}
                    {show.power && item.rxPower && (
                      <div className="text-[0.85em] text-gray-700 mt-0.5">
                        {item.rxPower.prescriptionNumber && <div>Rx {item.rxPower.prescriptionNumber}{item.rxPower.patientName ? ` · ${item.rxPower.patientName}` : ""}</div>}
                        {powerSnapshotLines(item.rxPower).map((t) => <div key={t}>{t}</div>)}
                      </div>
                    )}
                  </td>
                  {show.hsn && <td className="py-2">{(item as any).hsnCode || item.product?.hsnCode || "-"}</td>}
                  {show.gst && <td className="py-2 text-right">{(item as any).gstPercent != null ? `${(item as any).gstPercent}%` : "-"}</td>}
                  <td className="py-2 text-right">{formatCurrency(rate)}</td>
                  <td className="py-2 text-right">{qty}</td>
                  <td className="py-2 text-right">{formatCurrency(rate * qty)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="ml-auto w-72 space-y-1">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
          {discount > 0 && <div className="flex justify-between"><span>Discount</span><span>-{formatCurrency(discount)}</span></div>}
          <div className="flex justify-between"><span>{inv.taxMode === "INCLUSIVE" ? "GST (included in prices)" : "Tax (GST)"}</span><span>{formatCurrency(tax)}</span></div>
          <div className="flex justify-between font-bold text-[1.3em] border-t pt-1"><span>Grand Total</span><span>{formatCurrency(grand)}</span></div>
          <div className="flex justify-between"><span>Paid</span><span>{formatCurrency(paid)}</span></div>
          <div className="flex justify-between font-semibold"><span>Balance Due</span><span>{formatCurrency(balance)}</span></div>
        </div>

        {show.signature && <div className="mt-16 ml-auto w-56 border-t border-black pt-1 text-center">For {settings?.businessName || "Optical Store"}</div>}

        <div className="mt-10 pt-4 border-t text-center text-[0.85em] text-gray-600">
          {show.notes && inv.notes && <p className="text-left text-[0.92em] text-black mb-2 whitespace-pre-wrap">Note: {inv.notes}</p>}
          {show.thanks && <p className="font-semibold text-black">{show.thanks}</p>}
          <p className="whitespace-pre-line">{settings?.invoiceTerms || "Please retain this invoice for warranty, returns, and service records."}</p>
        </div>
      </div>
    );
  }
);

PrintableInvoice.displayName = "PrintableInvoice";
