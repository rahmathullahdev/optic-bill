import type { Prescription, PrescriptionTest, EyeMeasurement } from "@/types/prescription";
import { powerSummary, primaryTest } from "@/lib/prescriptions/power";
import { printLayoutOf, type PrintLayout } from "@/lib/settings/print-layout";

export interface RxShop {
  businessName?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  prescriptionNote?: string | null;
  printLayout?: PrintLayout | null;
  logo?: string | null;
}

export const RX_PRINT_TYPES = [
  { value: "rx", label: "Prescription (A4)" },
  { value: "report", label: "Medical report (A4)" },
  { value: "card", label: "Prescription card" },
] as const;
export type RxPrintType = (typeof RX_PRINT_TYPES)[number]["value"];

const TEST_LABELS: Record<string, string> = {
  OLD_LENS: "Old lens power",
  AR_READING: "AR reading",
  MANUAL_TESTING: "Manual testing",
  SPECTACLE: "Prescription",
};

const text = (v: unknown) => (v === undefined || v === null || v === "" ? "-" : String(v));
const date = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";

/** Whose eyes were tested: the named family member, or the customer. */
export function rxPatientName(rx: Prescription): string {
  return (rx.isForFamilyMember && rx.patientName) || rx.customerName || rx.patientName || "-";
}

const eyeCells = (eye: EyeMeasurement | undefined, va: boolean) => [eye?.sph, eye?.cyl, eye?.axis || null, ...(va ? [eye?.va] : [])];
const td = "border border-black px-1.5 py-1 text-center";

function PowerGrid({ test, contactLens, va }: { test?: PrescriptionTest | null; contactLens?: boolean; va: boolean }) {
  const cols = va ? 4 : 3;
  const heads = ["SPH", "CYL", "AXIS", ...(va ? ["VA"] : [])];
  const t = (test || {}) as any;
  const extra = [
    t.rightEyePrism || t.leftEyePrism ? ["Prism", t.rightEyePrism, t.leftEyePrism] : null,
    contactLens && (t.rightEyeBc || t.leftEyeBc) ? ["BC", t.rightEyeBc, t.leftEyeBc] : null,
    contactLens && (t.rightEyeDia || t.leftEyeDia) ? ["DIA", t.rightEyeDia, t.leftEyeDia] : null,
    t.rightEyePd || t.leftEyePd ? ["PD", t.rightEyePd, t.leftEyePd] : null,
  ].filter(Boolean) as [string, unknown, unknown][];
  return (
    <div>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr>
            <th className={td} rowSpan={2}></th>
            <th className={td} colSpan={cols}>RIGHT EYE (OD)</th>
            <th className={td} colSpan={cols}>LEFT EYE (OS)</th>
          </tr>
          <tr>{[...heads, ...heads].map((h, i) => <th key={i} className={td}>{h}</th>)}</tr>
        </thead>
        <tbody>
          <tr>
            <th className={td}>Distance</th>
            {[...eyeCells(t.rightEyeDv, va), ...eyeCells(t.leftEyeDv, va)].map((v, i) => <td key={i} className={td}>{text(v)}</td>)}
          </tr>
          <tr>
            <th className={td}>Near</th>
            {[...eyeCells(t.rightEyeNv, va), ...eyeCells(t.leftEyeNv, va)].map((v, i) => <td key={i} className={td}>{text(v)}</td>)}
          </tr>
          <tr>
            <th className={td}>Add</th>
            <td className={td} colSpan={cols}>{text(t.rightEyeAdd)}</td>
            <td className={td} colSpan={cols}>{text(t.leftEyeAdd)}</td>
          </tr>
          {extra.map(([label, r, l]) => (
            <tr key={label}><th className={td}>{label}</th><td className={td} colSpan={cols}>{text(r)}</td><td className={td} colSpan={cols}>{text(l)}</td></tr>
          ))}
        </tbody>
      </table>
      {t.totalPd && <p className="mt-1 text-[12px]">IPD (both eyes): <b>{t.totalPd}</b></p>}
    </div>
  );
}

function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-[12px]">
      {rows.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} className="flex gap-2"><dt className="w-28 shrink-0 text-neutral-600">{k}</dt><dd className="font-medium break-words">{v}</dd></div>
      ))}
    </dl>
  );
}

/** One A4 page: the prescription alone, or the medical report with every test taken.
 *  The sheet is printed with no page margin (so the browser adds no header or footer
 *  lines); the 10 mm border is inside the page instead. */
function RxPage({ rx, shop, report, last }: { rx: Prescription; shop: RxShop | null; report: boolean; last?: boolean }) {
  const r = rx as any;
  const show = printLayoutOf(shop).prescription;
  const main = primaryTest(rx.tests);
  const others = report ? (rx.tests || []).filter((t) => t !== main) : [];
  return (
    <section data-testid="rx-page" className="mx-auto flex min-h-[277mm] w-[190mm] flex-col gap-5 bg-white p-6 text-black print:min-h-[285mm] print:w-[210mm] print:p-[10mm]" style={last ? undefined : { breakAfter: "page" }}>
      <header className="border-b-2 border-black pb-3 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, printed as is */}
        {show.logo && shop?.logo && <img src={shop.logo} alt="" className="mx-auto mb-2 max-h-16 max-w-48 object-contain" />}
        <h1 className="text-xl font-bold uppercase">{shop?.businessName || "Optical store"}</h1>
        {show.address && shop?.address && <p className="text-[12px] whitespace-pre-line">{shop.address}</p>}
        <p className="text-[12px]">{[shop?.phone, shop?.email].filter(Boolean).join(" | ")}</p>
      </header>
      <h2 className="text-center text-sm font-bold uppercase tracking-wide">
        {report ? "Eye examination report" : show.title ? show.title : rx.prescriptionType === "CONTACT_LENS" ? "Contact lens prescription" : "Eye prescription"}
      </h2>
      <Facts rows={[
        ["Patient", rxPatientName(rx)],
        ["Rx number", rx.prescriptionNumber],
        ["Age / gender", [rx.patientAge ? `${rx.patientAge} yrs` : "", rx.patientGender].filter(Boolean).join(" / ")],
        ["Date", date(rx.prescriptionDate || rx.createdAt)],
        ["Mobile", show.contact ? rx.patientMobile || rx.customerPhone : null],
        ["Customer", rx.isForFamilyMember ? rx.customerName : null],
      ]} />
      <PowerGrid test={main} contactLens={rx.prescriptionType === "CONTACT_LENS"} va={show.va} />
      {others.map((t) => (
        <div key={t.testType}>
          <h3 className="mb-1 text-[12px] font-bold uppercase">{TEST_LABELS[t.testType] || t.testType}</h3>
          <PowerGrid test={t} contactLens={rx.prescriptionType === "CONTACT_LENS"} va={show.va} />
        </div>
      ))}
      {show.lens && <Facts rows={[
        ["Lens type", (rx.lensTypes || []).join(", ")],
        ["Recommended", (r.lensRecommendations || []).join(", ")],
      ]} />}
      {report && rx.notes && (
        <div className="text-[12px]"><h3 className="font-bold uppercase">Clinical notes</h3><p className="whitespace-pre-line">{rx.notes}</p></div>
      )}
      <footer className="mt-auto flex items-end justify-between gap-8 pt-12 text-[12px]">
        <p className="whitespace-pre-line">{shop?.prescriptionNote}</p>
        {show.signature && <div className="min-w-52 border-t border-black pt-1 text-center">
          <p className="font-medium">{rx.doctorName || "Optometrist"}</p>
          {rx.doctorRegistrationNumber && <p>Reg. no. {rx.doctorRegistrationNumber}</p>}
        </div>}
      </footer>
    </section>
  );
}

/** Wallet-size card; several fit on one A4 sheet to be cut apart. */
function RxCard({ rx, shop }: { rx: Prescription; shop: RxShop | null }) {
  const t = primaryTest(rx.tests) as any;
  return (
    <section data-testid="rx-card" className="flex h-[56mm] w-[90mm] flex-col overflow-hidden rounded border border-black bg-white p-2 text-[10px] leading-tight text-black" style={{ breakInside: "avoid" }}>
      <header className="border-b border-black pb-1">
        <p className="truncate text-[12px] font-bold uppercase">{shop?.businessName || "Optical store"}</p>
        <p className="truncate">{[shop?.phone, shop?.address].filter(Boolean).join(" | ")}</p>
      </header>
      <div className="flex justify-between gap-2 py-1">
        <span className="truncate font-bold">{rxPatientName(rx)}{rx.patientAge ? ` (${rx.patientAge})` : ""}</span>
        <span className="shrink-0">{rx.prescriptionNumber} | {date(rx.prescriptionDate || rx.createdAt)}</span>
      </div>
      <table className="w-full border-collapse">
        <thead><tr>{["", "Distance", "Add", "PD", "VA"].map((h) => <th key={h} className="border border-black px-1">{h}</th>)}</tr></thead>
        <tbody>
          {(["right", "left"] as const).map((side) => (
            <tr key={side}>
              <th className="border border-black px-1">{side === "right" ? "R" : "L"}</th>
              <td className="border border-black px-1 text-center">{powerSummary(t?.[`${side}EyeDv`])}</td>
              <td className="border border-black px-1 text-center">{text(t?.[`${side}EyeAdd`])}</td>
              <td className="border border-black px-1 text-center">{text(t?.[`${side}EyePd`])}</td>
              <td className="border border-black px-1 text-center">{text(t?.[`${side}EyeDv`]?.va)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1">{[t?.totalPd ? `IPD ${t.totalPd}` : "", (rx.lensTypes || []).join(", "), rx.cardDescription].filter(Boolean).join(" | ")}</p>
      {rx.doctorName && <p className="mt-auto truncate">Tested by {rx.doctorName}{rx.doctorRegistrationNumber ? `, Reg. ${rx.doctorRegistrationNumber}` : ""}</p>}
    </section>
  );
}

const CARDS_PER_SHEET = 8;

export function PrintableRx({ prescriptions, shop, type }: { prescriptions: Prescription[]; shop: RxShop | null; type: RxPrintType }) {
  if (type === "card") {
    // 8 cards (2 x 4) per A4 sheet, each sheet with its own 10 mm border.
    const sheets = Array.from({ length: Math.ceil(prescriptions.length / CARDS_PER_SHEET) }, (_, i) => prescriptions.slice(i * CARDS_PER_SHEET, (i + 1) * CARDS_PER_SHEET));
    return (
      <div>
        {sheets.map((sheet, i) => (
          <div key={i} data-testid="rx-card-sheet" className="flex flex-wrap content-start gap-[4mm] bg-white p-2 print:p-[10mm]" style={i < sheets.length - 1 ? { breakAfter: "page" } : undefined}>
            {sheet.map((rx) => <RxCard key={rx.id} rx={rx} shop={shop} />)}
          </div>
        ))}
      </div>
    );
  }
  return <div>{prescriptions.map((rx, i) => <RxPage key={rx.id} rx={rx} shop={shop} report={type === "report"} last={i === prescriptions.length - 1} />)}</div>;
}
