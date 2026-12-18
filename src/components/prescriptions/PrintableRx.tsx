import { Fragment } from "react";
import type { Prescription, PrescriptionTest, EyeMeasurement } from "@/types/prescription";
import { powerSummary, primaryTest } from "@/lib/prescriptions/power";
import { printLayoutOf, rxPaperOf, type PrintLayout, type RxPaper } from "@/lib/settings/print-layout";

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
  { value: "rx", label: "Prescription" },
  { value: "report", label: "Medical report" },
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

/** Narrow paper: one row per eye and distance/near, so it fits a 58 mm roll. */
function CompactPowerGrid({ test, contactLens, va }: { test?: PrescriptionTest | null; contactLens?: boolean; va: boolean }) {
  const t = (test || {}) as any;
  const c = "border border-black px-0.5 py-px text-center";
  const hasNear = [t.rightEyeNv, t.leftEyeNv].some((e: EyeMeasurement | undefined) => e && (e.sph || e.cyl));
  const rows: [string, EyeMeasurement | undefined][] = [["R DV", t.rightEyeDv], ...(hasNear ? [["R NV", t.rightEyeNv]] as [string, EyeMeasurement | undefined][] : []), ["L DV", t.leftEyeDv], ...(hasNear ? [["L NV", t.leftEyeNv]] as [string, EyeMeasurement | undefined][] : [])];
  const pair = (label: string, r: unknown, l: unknown) => (r || l ? <p>{label}: R {text(r)} &nbsp;L {text(l)}</p> : null);
  return (
    <div className="space-y-0.5">
      <table className="w-full border-collapse">
        <thead><tr>{["", "SPH", "CYL", "AXIS", ...(va ? ["VA"] : [])].map((h, i) => <th key={i} className={c}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, e]) => (
            <tr key={label}><th className={c}>{label}</th>{eyeCells(e, va).map((v, i) => <td key={i} className={c}>{text(v)}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {pair("ADD", t.rightEyeAdd, t.leftEyeAdd)}
      {pair("PD", t.rightEyePd, t.leftEyePd)}
      {pair("Prism", t.rightEyePrism, t.leftEyePrism)}
      {contactLens && pair("BC", t.rightEyeBc, t.leftEyeBc)}
      {contactLens && pair("DIA", t.rightEyeDia, t.leftEyeDia)}
      {t.totalPd && <p>IPD: <b>{t.totalPd}</b></p>}
    </div>
  );
}

function PowerGrid({ test, contactLens, va, compact }: { test?: PrescriptionTest | null; contactLens?: boolean; va: boolean; compact?: boolean }) {
  if (compact) return <CompactPowerGrid test={test} contactLens={contactLens} va={va} />;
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

function Facts({ rows, compact }: { rows: [string, string | null | undefined][]; compact?: boolean }) {
  return (
    <dl className={compact ? "space-y-px" : "grid grid-cols-2 gap-x-8 gap-y-1 text-[12px]"}>
      {rows.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} className={compact ? "flex gap-1" : "flex gap-2"}><dt className={compact ? "shrink-0 text-neutral-600" : "w-28 shrink-0 text-neutral-600"}>{k}{compact ? ":" : ""}</dt><dd className="font-medium break-words">{v}</dd></div>
      ))}
    </dl>
  );
}

/** One page: the prescription alone, or the medical report with every test taken.
 *  The page is the paper's size and is printed with no page margin (so the browser adds
 *  no header or footer lines); the shop's margins are inside the page instead. A page is
 *  kept a little shorter than the sheet so it never spills onto an empty one. Roll paper
 *  has no height: the page is as long as the prescription. */
function RxPage({ rx, shop, report, last, paper }: { rx: Prescription; shop: RxShop | null; report: boolean; last?: boolean; paper: RxPaper }) {
  const r = rx as any;
  const show = printLayoutOf(shop).prescription;
  const main = primaryTest(rx.tests);
  const others = report ? (rx.tests || []).filter((t) => t !== main) : [];
  const compact = paper.compact;
  const small = compact ? "text-[10px]" : "text-[12px]";
  // Short sheets (A5 horizontal, custom) get tighter spacing so the signature stays on the page.
  const short = !compact && paper.h > 0 && paper.h < 180;
  return (
    <section
      data-testid="rx-page"
      data-paper={paper.code}
      className={`mx-auto flex flex-col bg-white text-black ${compact ? "gap-2 text-[10px] leading-tight" : short ? "gap-2" : "gap-5"}`}
      style={{
        width: `${paper.w}mm`,
        minHeight: paper.h ? `${Math.max(paper.h - 12, 20)}mm` : undefined,
        padding: `${paper.top}mm ${paper.right}mm ${paper.top}mm ${paper.left}mm`,
        ...(last || !paper.h ? {} : { breakAfter: "page" as const }),
      }}
    >
      <header className={`border-black text-center ${compact ? "border-b pb-1" : short ? "border-b-2 pb-1" : "border-b-2 pb-3"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, printed as is */}
        {show.logo && shop?.logo && <img src={shop.logo} alt="" className={`mx-auto object-contain ${compact || short ? "mb-1 max-h-10 max-w-full" : "mb-2 max-h-16 max-w-48"}`} />}
        <h1 className={`font-bold uppercase ${compact ? "text-[13px]" : short ? "text-base" : "text-xl"}`}>{shop?.businessName || "Optical store"}</h1>
        {show.address && shop?.address && <p className={`${small} whitespace-pre-line`}>{shop.address}</p>}
        <p className={small}>{[shop?.phone, shop?.email].filter(Boolean).join(" | ")}</p>
      </header>
      <h2 className={`text-center font-bold uppercase tracking-wide ${compact ? "text-[11px]" : "text-sm"}`}>
        {report ? "Eye examination report" : show.title ? show.title : rx.prescriptionType === "CONTACT_LENS" ? "Contact lens prescription" : "Eye prescription"}
      </h2>
      <Facts rows={[
        ["Patient", rxPatientName(rx)],
        ["Rx number", rx.prescriptionNumber],
        ["Age / gender", [rx.patientAge ? `${rx.patientAge} yrs` : "", rx.patientGender].filter(Boolean).join(" / ")],
        ["Date", date(rx.prescriptionDate || rx.createdAt)],
        ["Mobile", show.contact ? rx.patientMobile || rx.customerPhone : null],
        ["Customer", rx.isForFamilyMember ? rx.customerName : null],
      ]} compact={compact} />
      <PowerGrid test={main} contactLens={rx.prescriptionType === "CONTACT_LENS"} va={show.va} compact={compact} />
      {others.map((t) => (
        <div key={t.testType}>
          <h3 className={`mb-1 font-bold uppercase ${small}`}>{TEST_LABELS[t.testType] || t.testType}</h3>
          <PowerGrid test={t} contactLens={rx.prescriptionType === "CONTACT_LENS"} va={show.va} compact={compact} />
        </div>
      ))}
      {show.lens && <Facts rows={[
        ["Lens type", (rx.lensTypes || []).join(", ")],
        ["Recommended", (r.lensRecommendations || []).join(", ")],
      ]} compact={compact} />}
      {report && rx.notes && (
        <div className={small}><h3 className="font-bold uppercase">Clinical notes</h3><p className="whitespace-pre-line">{rx.notes}</p></div>
      )}
      <footer className={`mt-auto flex justify-between ${compact ? "flex-col items-stretch gap-2 pt-4" : short ? "items-end gap-8 pt-6" : "items-end gap-8 pt-12"} ${small}`}>
        <p className="whitespace-pre-line">{shop?.prescriptionNote}</p>
        {show.signature && <div className={`border-t border-black pt-1 text-center ${compact ? "" : "min-w-52"}`}>
          <p className="font-medium">{rx.doctorName || "Optometrist"}</p>
          {rx.doctorRegistrationNumber && <p>Reg. no. {rx.doctorRegistrationNumber}</p>}
        </div>}
      </footer>
    </section>
  );
}

/** Wallet-size card; several fit on one A4 sheet to be cut apart. */
function RxCard({ rx, shop, w, h }: { rx: Prescription; shop: RxShop | null; w: number; h: number }) {
  const t = primaryTest(rx.tests) as any;
  return (
    <section data-testid="rx-card" className="flex shrink-0 flex-col overflow-hidden rounded border border-black bg-white p-2 text-[10px] leading-tight text-black" style={{ width: `${w}mm`, height: `${h}mm`, breakInside: "avoid" }}>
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

/** How many cards of this size fit on one A4 sheet inside its 10 mm border, 4 mm apart. */
export function rxCardsPerSheet(w: number, h: number) {
  return Math.max(1, Math.floor((190 + 4) / (w + 4))) * Math.max(1, Math.floor((277 + 4) / (h + 4)));
}

/** paper: the size for this print; the shop's prescription paper when left out. */
export function PrintableRx({ prescriptions, shop, type, paper }: { prescriptions: Prescription[]; shop: RxShop | null; type: RxPrintType; paper?: RxPaper }) {
  const layout = printLayoutOf(shop).prescription;
  if (type === "card") {
    // Cards are cut from A4 sheets: as many as fit, each sheet with its own 10 mm border.
    const w = layout.cardWidth, h = layout.cardHeight, perSheet = rxCardsPerSheet(w, h);
    const sheets = Array.from({ length: Math.ceil(prescriptions.length / perSheet) }, (_, i) => prescriptions.slice(i * perSheet, (i + 1) * perSheet));
    return (
      <div>
        {sheets.map((sheet, i) => (
          <div key={i} data-testid="rx-card-sheet" className="flex flex-wrap content-start gap-[4mm] bg-white p-2 print:p-[10mm]" style={i < sheets.length - 1 ? { breakAfter: "page" } : undefined}>
            {sheet.map((rx) => <RxCard key={rx.id} rx={rx} shop={shop} w={w} h={h} />)}
          </div>
        ))}
      </div>
    );
  }
  const size = paper || rxPaperOf(layout);
  return (
    <div>
      {prescriptions.map((rx, i) => {
        const last = i === prescriptions.length - 1;
        return (
          <Fragment key={rx.id}>
            <RxPage rx={rx} shop={shop} report={type === "report"} last={last} paper={size} />
            {/* Roll paper runs on: a cut line between prescriptions instead of a new page. */}
            {!size.h && !last && <div className="mx-auto border-t border-dashed border-black" style={{ width: `${size.w}mm` }} />}
          </Fragment>
        );
      })}
    </div>
  );
}
