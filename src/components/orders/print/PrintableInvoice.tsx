import { forwardRef } from "react";
import { ApiInvoice } from "@/types/order";
import { ApiCustomer } from "@/types/customer";
import { formatCurrency } from "@/lib/utils";
import { billTitle, isOrder } from "@/lib/invoices/stage";
import { InvoiceLineItem } from "../InvoiceLineItems";
import { powerSnapshotLines } from "@/lib/prescriptions/power";

export interface PrintableInvoiceProps {
  invoice: ApiInvoice;
  customer: ApiCustomer | null;
  lineItems: InvoiceLineItem[];
  settings?: any;
}

export const PrintableInvoice = forwardRef<HTMLDivElement, PrintableInvoiceProps>(
  ({ invoice, customer, lineItems, settings }, ref) => {
    const inv: any = invoice || {};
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
      <div ref={ref} className="bg-white text-black w-[210mm] min-h-[297mm] mx-auto p-8 text-[12px] leading-tight print:w-full print:min-h-0">
        <style dangerouslySetInnerHTML={{ __html: `@media print{@page{size:A4;margin:10mm}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}` }} />
        <div className="flex justify-between border-b pb-4 mb-4">
          <div>
            <h1 className="text-2xl font-bold">{settings?.businessName || "Optical Store"}</h1>
            <p>{settings?.address || ""}</p>
            <p>{[settings?.phone, settings?.email].filter(Boolean).join(" | ")}</p>
            {settings?.gstNumber && <p className="font-semibold">GSTIN: {settings.gstNumber}</p>}
          </div>
          <div className="text-right">
            <h2 className="text-xl font-bold">{billTitle(inv)}</h2>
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
            {customer?.address && <p>{customer.address}</p>}
          </div>
          <div className="text-right">
            {inv.deliveryDate && <p><span className="font-semibold">Delivery Date:</span> {new Date(inv.deliveryDate).toLocaleDateString("en-IN")}</p>}
            {inv.prescriptionId && <p><span className="font-semibold">Prescription:</span> #{inv.prescriptionId}</p>}
          </div>
        </div>

        <table className="w-full border-collapse mb-4">
          <thead>
            <tr className="border-b border-black">
              <th className="text-left py-2">#</th><th className="text-left py-2">Item</th><th className="text-right py-2">Rate</th><th className="text-right py-2">Qty</th><th className="text-right py-2">Amount</th>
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
                    {item.product?.sku && <div className="text-[10px] text-gray-600">{item.product.sku}</div>}
                    {item.details?.map((d) => <div key={d} className="text-[10px] text-gray-700">{d}</div>)}
                    {item.rxPower && (
                      <div className="text-[10px] text-gray-700 mt-0.5">
                        {item.rxPower.prescriptionNumber && <div>Rx {item.rxPower.prescriptionNumber}{item.rxPower.patientName ? ` · ${item.rxPower.patientName}` : ""}</div>}
                        {powerSnapshotLines(item.rxPower).map((t) => <div key={t}>{t}</div>)}
                      </div>
                    )}
                  </td>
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
          <div className="flex justify-between font-bold text-base border-t pt-1"><span>Grand Total</span><span>{formatCurrency(grand)}</span></div>
          <div className="flex justify-between"><span>Paid</span><span>{formatCurrency(paid)}</span></div>
          <div className="flex justify-between font-semibold"><span>Balance Due</span><span>{formatCurrency(balance)}</span></div>
        </div>

        <div className="mt-10 pt-4 border-t text-center text-[10px] text-gray-600">
          {inv.notes && <p className="text-left text-[11px] text-black mb-2 whitespace-pre-wrap">Note: {inv.notes}</p>}
          <p className="font-semibold text-black">Thank you for your business!</p>
          <p className="whitespace-pre-line">{settings?.invoiceTerms || "Please retain this invoice for warranty, returns, and service records."}</p>
        </div>
      </div>
    );
  }
);

PrintableInvoice.displayName = "PrintableInvoice";
