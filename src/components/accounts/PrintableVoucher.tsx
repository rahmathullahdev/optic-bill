import { forwardRef } from "react";
import { VOUCHER_TYPES, type Voucher, type VoucherLine } from "@/lib/accounts/groups";
import { formatCurrency } from "@/lib/utils";

interface PrintableVoucherProps {
  voucher: (Omit<Voucher, "lines"> & { lines: (VoucherLine & { ledger: string })[] }) | null;
  shop?: { businessName?: string | null; address?: string | null; phone?: string | null } | null;
}

/** One voucher on paper, with room for signatures. */
export const PrintableVoucher = forwardRef<HTMLDivElement, PrintableVoucherProps>(({ voucher, shop }, ref) => (
  <div ref={ref} className="bg-white p-10 text-sm text-black">
    {voucher && (
      <>
        <div className="mb-4 border-b border-black pb-3 text-center">
          <div className="text-lg font-bold">{shop?.businessName}</div>
          <div>{[shop?.address, shop?.phone].filter(Boolean).join(" · ")}</div>
          <div className="mt-2 font-semibold">{VOUCHER_TYPES[voucher.type]} Voucher</div>
        </div>
        <div className="mb-3 flex justify-between"><span>Voucher no. <b>{voucher.number}</b></span><span>Date <b>{new Date(voucher.date).toLocaleDateString("en-IN")}</b></span></div>
        {voucher.branchName && <div className="mb-3">Branch <b>{voucher.branchName}</b></div>}
        <table className="w-full border-collapse">
          <thead><tr>{["Ledger", "Debit", "Credit"].map((h) => <th key={h} className={`border border-black px-2 py-1 ${h === "Ledger" ? "text-left" : "w-32 text-right"}`}>{h}</th>)}</tr></thead>
          <tbody>
            {voucher.lines.map((l, i) => (
              <tr key={i}>
                <td className={`border border-black px-2 py-1 ${l.credit ? "pl-8" : ""}`}>{l.ledger}</td>
                <td className="border border-black px-2 py-1 text-right">{l.debit ? formatCurrency(l.debit) : ""}</td>
                <td className="border border-black px-2 py-1 text-right">{l.credit ? formatCurrency(l.credit) : ""}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="border border-black px-2 py-1">Total</td>
              <td className="border border-black px-2 py-1 text-right">{formatCurrency(voucher.lines.reduce((s, l) => s + l.debit, 0))}</td>
              <td className="border border-black px-2 py-1 text-right">{formatCurrency(voucher.lines.reduce((s, l) => s + l.credit, 0))}</td>
            </tr>
          </tfoot>
        </table>
        {voucher.narration && <p className="mt-3">Being: {voucher.narration}</p>}
        <div className="mt-16 flex justify-between"><span>Prepared by</span><span>Received by</span><span>Authorised by</span></div>
      </>
    )}
  </div>
));
PrintableVoucher.displayName = "PrintableVoucher";
