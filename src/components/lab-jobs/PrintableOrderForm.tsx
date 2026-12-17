import { forwardRef } from "react";
import type { ApiInvoice, ApiInvoiceLine } from "@/types/order";
import type { ApiCustomer } from "@/types/customer";
import type { Prescription } from "@/types/prescription";
import { powerSnapshot, type RxEye, type RxEyePower, type RxPowerSnapshot } from "@/lib/prescriptions/power";
import { WEARING_EYE_FIELDS, WEARING_FRAME_FIELDS, type Wearing } from "@/lib/prescriptions/wearing";
import { formatCurrency } from "@/lib/utils";

export interface PrintableOrderFormProps {
  invoice: ApiInvoice;
  customer?: ApiCustomer | null;
  settings?: { businessName?: string | null; address?: string | null; phone?: string | null; email?: string | null } | null;
  /** Prescriptions referenced by the lines, keyed by id, for the full DV/NV grid and lens type. */
  prescriptions?: Record<string, Prescription>;
}

const fmtDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

const cell = (v: unknown) => (v === undefined || v === null || v === "" ? "-" : String(v));

/** The power to print for a line: the live prescription if we have it, else the snapshot taken at sale. */
function lineSnapshot(line: ApiInvoiceLine, prescriptions: Record<string, Prescription>): RxPowerSnapshot | null {
  const rx = line.prescriptionId ? prescriptions[String(line.prescriptionId)] : undefined;
  const eyes = (line.rxEyes?.length ? line.rxEyes : ["R", "L"]) as RxEye[];
  if (rx) return powerSnapshot(rx, eyes);
  return line.rxPower ?? null;
}

function EyeCells({ eye }: { eye: RxEyePower | null | undefined }) {
  return (
    <>
      <td className="border border-black px-1 text-center">{cell(eye?.sph)}</td>
      <td className="border border-black px-1 text-center">{cell(eye?.cyl)}</td>
      <td className="border border-black px-1 text-center">{cell(eye?.axis)}</td>
      <td className="border border-black px-1 text-center">{cell(eye?.pd)}</td>
      <td className="border border-black px-1 text-center">{cell(eye?.va)}</td>
    </>
  );
}

function NvCells({ eye }: { eye: RxEyePower | null | undefined }) {
  const nv = eye?.nv;
  return (
    <>
      <td className="border border-black px-1 text-center">{cell(nv?.sph)}</td>
      <td className="border border-black px-1 text-center">{cell(nv?.cyl)}</td>
      <td className="border border-black px-1 text-center">{cell(nv?.axis)}</td>
      <td className="border border-black px-1 text-center">-</td>
      <td className="border border-black px-1 text-center">{cell(nv?.va)}</td>
    </>
  );
}

function RxGrid({ snap }: { snap: RxPowerSnapshot }) {
  const showR = snap.eyes?.includes("R") ?? true;
  const showL = snap.eyes?.includes("L") ?? true;
  return (
    <table className="w-full border-collapse text-[11px] mt-1" data-testid="order-form-rx-grid">
      <thead>
        <tr>
          <th className="border border-black px-1 w-8"></th>
          <th className="border border-black px-1 text-center" colSpan={5}>{showR ? "✔ " : ""}RIGHT EYE (OD)</th>
          <th className="border border-black px-1 text-center" colSpan={5}>{showL ? "✔ " : ""}LEFT EYE (OS)</th>
        </tr>
        <tr>
          <th className="border border-black px-1"></th>
          {["SPH", "CYL", "AXIS", "PD", "VA", "SPH", "CYL", "AXIS", "PD", "VA"].map((h, i) => (
            <th key={i} className="border border-black px-1 text-center font-semibold">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="border border-black px-1 font-semibold">DV</td>
          <EyeCells eye={showR ? snap.right : null} />
          <EyeCells eye={showL ? snap.left : null} />
        </tr>
        <tr>
          <td className="border border-black px-1 font-semibold">NV</td>
          <NvCells eye={showR ? snap.right : null} />
          <NvCells eye={showL ? snap.left : null} />
        </tr>
        <tr>
          <td className="border border-black px-1 font-semibold">ADD</td>
          <td className="border border-black px-1" colSpan={5}>{showR ? cell(snap.right?.add) : "-"}</td>
          <td className="border border-black px-1" colSpan={5}>{showL ? cell(snap.left?.add) : "-"}</td>
        </tr>
        <tr>
          <td className="border border-black px-1 font-semibold">IPD</td>
          <td className="border border-black px-1" colSpan={10}>{cell(snap.totalPd)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** Frame fitting measurements, so the lab can centre the lenses. */
function WearingGrid({ wearing }: { wearing: Wearing }) {
  const eyeFields = WEARING_EYE_FIELDS.filter((f) => wearing.right?.[f.key] || wearing.left?.[f.key]);
  const frameFields = WEARING_FRAME_FIELDS.filter((f) => wearing[f.key]);
  return (
    <div className="mt-2 text-[11px]" data-testid="order-form-wearing">
      <div className="font-semibold">Fitting measurements</div>
      {eyeFields.length > 0 && (
        <table className="mt-1 border-collapse">
          <thead><tr><th className="w-8 border border-black px-1" />{eyeFields.map((f) => <th key={f.key} className="border border-black px-2">{f.label} ({f.unit})</th>)}</tr></thead>
          <tbody>{(["right", "left"] as const).map((side) => <tr key={side}><td className="border border-black px-1 font-semibold">{side === "right" ? "R" : "L"}</td>{eyeFields.map((f) => <td key={f.key} className="border border-black px-2 text-center">{cell(wearing[side]?.[f.key])}</td>)}</tr>)}</tbody>
        </table>
      )}
      {frameFields.length > 0 && <div className="mt-1">{frameFields.map((f) => `${f.label}: ${wearing[f.key]}${f.unit === "°" ? "°" : ` ${f.unit}`}`).join("   ")}</div>}
      {wearing.note && <div className="mt-1">Note: {wearing.note}</div>}
    </div>
  );
}

/**
 * The workshop sheet for an order: who it is for, when it is due, and every
 * line with its full prescription grid and lens type. Mirrors the reference
 * ERP's "Order Form" print. No prices, so it can go straight to the lab.
 */
export const PrintableOrderForm = forwardRef<HTMLDivElement, PrintableOrderFormProps>(
  ({ invoice, customer, settings, prescriptions = {} }, ref) => {
    const inv: any = invoice || {};
    const lines: ApiInvoiceLine[] = invoice?.lines || [];
    const customerName = customer?.fullName || inv.customerName || "Walk-in Customer";
    const customerPhone = customer?.phone || inv.customerPhone;
    const balance = Math.max(0, Number(inv.balanceAmount ?? (Number(inv.grandTotal || 0) - Number(inv.amountPaid ?? inv.paidAmount ?? 0))));

    return (
      <div ref={ref} className="bg-white text-black w-[210mm] mx-auto p-8 text-[12px] leading-tight print:w-full" data-testid="order-form">
        <style dangerouslySetInnerHTML={{ __html: `@media print{@page{size:A4;margin:10mm}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}` }} />
        <div className="border-b-2 border-black pb-2 mb-2">
          <h1 className="text-xl font-bold">{settings?.businessName || "Optical Store"}</h1>
          <p>{[settings?.address, settings?.phone].filter(Boolean).join(" · ")}</p>
        </div>
        <h2 className="text-center text-lg font-bold underline mb-2">ORDER FORM</h2>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div>
            <p><span className="font-semibold">Customer Name :</span> {customerName}</p>
            {customerPhone && <p><span className="font-semibold">Mobile :</span> {customerPhone}</p>}
            {inv.notes && <p className="mt-1 whitespace-pre-wrap"><span className="font-semibold">Notes :</span> {inv.notes}</p>}
          </div>
          <div>
            <p><span className="font-semibold">Order Number :</span> {inv.invoiceNumber || inv.id}</p>
            <p><span className="font-semibold">Date of Order :</span> {fmtDate(inv.createdAt || inv.invoiceDate)}</p>
            <p><span className="font-semibold">Date of Delivery :</span> {fmtDate(inv.deliveryDate)}</p>
            {balance > 0 && <p><span className="font-semibold">Balance Due :</span> {formatCurrency(balance)}</p>}
          </div>
        </div>

        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="border border-black px-2 py-1 text-left w-12">SL NO</th>
              <th className="border border-black px-2 py-1 text-left">PRODUCT DETAILS</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, idx) => {
              const snap = lineSnapshot(line, prescriptions);
              const rx = line.prescriptionId ? prescriptions[String(line.prescriptionId)] : undefined;
              const lensTypes = rx?.lensTypes?.length ? rx.lensTypes : snap?.lensTypes || [];
              const eyeTag = snap?.eyes?.length && snap.eyes.length < 2 ? ` [${snap.eyes[0]}]` : "";
              return (
                <tr key={`${line.productId}-${idx}`} className="align-top">
                  <td className="border border-black px-2 py-1">{idx + 1}</td>
                  <td className="border border-black px-2 py-1">
                    <div className="font-semibold">
                      {line.productName || `Item ${line.productId}`}{eyeTag}
                      {Number(line.quantity) > 1 ? ` × ${line.quantity}` : ""}
                    </div>
                    {snap && (
                      <>
                        <div className="text-[11px] text-gray-800">
                          {snap.prescriptionNumber ? `Rx ${snap.prescriptionNumber}` : ""}
                          {snap.patientName ? ` · Patient: ${snap.patientName}` : ""}
                        </div>
                        <RxGrid snap={snap} />
                        {lensTypes.length > 0 && (
                          <div className="mt-1"><span className="font-semibold">Lens Type</span> {lensTypes.map((t) => `✔ ${t}`).join("  ")}</div>
                        )}
                      </>
                    )}
                    {line.wearing && <WearingGrid wearing={line.wearing} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="grid grid-cols-3 gap-4 mt-10 text-center text-[11px]">
          <div className="border-t border-black pt-1">Prepared by</div>
          <div className="border-t border-black pt-1">Lab / Fitting</div>
          <div className="border-t border-black pt-1">Checked by</div>
        </div>
      </div>
    );
  }
);

PrintableOrderForm.displayName = "PrintableOrderForm";
