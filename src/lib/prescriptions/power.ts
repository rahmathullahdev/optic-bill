/** Helpers shared by the prescription form, list and detail views. */

export interface EyeValues {
  sph?: string | null;
  cyl?: string | null;
  axis?: number | string | null;
  va?: string | null;
}

/** Formats a dioptre value as +2.50 / -1.25 (blank stays blank). */
export function formatDioptre(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return (rounded > 0 ? "+" : "") + rounded.toFixed(2);
}

/**
 * Transposes a sphero-cylinder between plus- and minus-cylinder forms:
 * new sph = sph + cyl, new cyl = −cyl, axis rotated by 90°.
 * Returns the input unchanged when there is no cylinder to transpose.
 */
export function transposeEye(eye: EyeValues | undefined | null): EyeValues | undefined | null {
  if (!eye) return eye;
  const sph = parseFloat(String(eye.sph ?? ""));
  const cyl = parseFloat(String(eye.cyl ?? ""));
  if (!Number.isFinite(cyl) || cyl === 0) return eye;
  const axis = parseFloat(String(eye.axis ?? ""));
  return {
    ...eye,
    sph: formatDioptre((Number.isFinite(sph) ? sph : 0) + cyl),
    cyl: formatDioptre(-cyl),
    axis: Number.isFinite(axis) ? ((axis + 90) % 180 || 180) : eye.axis,
  };
}

/** Short "−1.00 / −0.50 × 90" text for a list cell; "—" when nothing recorded. */
export function powerSummary(eye: EyeValues | undefined | null): string {
  if (!eye || (!eye.sph && !eye.cyl)) return "—";
  const parts = [eye.sph || "0.00"];
  if (eye.cyl) parts.push(`/ ${eye.cyl}`);
  if (eye.cyl && eye.axis !== undefined && eye.axis !== null && eye.axis !== "") parts.push(`× ${eye.axis}`);
  return parts.join(" ");
}

export type RxEye = "R" | "L";

export interface RxEyePower {
  sph?: string | null;
  cyl?: string | null;
  axis?: number | string | null;
  va?: string | null;
  add?: string | null;
  pd?: string | null;
  /** Near-vision reading, when the test recorded one (printed on the order form). */
  nv?: EyeValues | null;
}

/**
 * The power copied onto an invoice line and its lab job when a lens is sold
 * against a prescription. A snapshot, so later edits to the Rx do not change
 * what the lab was told to make.
 */
export interface RxPowerSnapshot {
  prescriptionId: string;
  prescriptionNumber?: string | null;
  patientName?: string | null;
  testType?: string | null;
  /** Which eyes this line is for (a single lens is one eye). */
  eyes: RxEye[];
  right?: RxEyePower | null;
  left?: RxEyePower | null;
  totalPd?: string | null;
  /** Lens types ticked on the prescription (Progressive, Bifocal…), for the order form. */
  lensTypes?: string[] | null;
}

const eyePower = (test: any, side: "right" | "left"): RxEyePower | null => {
  const dv = test?.[`${side}EyeDv`] || {};
  const nv = test?.[`${side}EyeNv`] || {};
  const add = test?.[`${side}EyeAdd`] ?? null;
  const pd = test?.[`${side}EyePd`] ?? null;
  if (!dv.sph && !dv.cyl && !add) return null;
  const hasNv = !!(nv.sph || nv.cyl);
  return {
    sph: dv.sph ?? null, cyl: dv.cyl ?? null, axis: dv.axis ?? null, va: dv.va ?? null, add, pd,
    nv: hasNv ? { sph: nv.sph ?? null, cyl: nv.cyl ?? null, axis: nv.axis ?? null, va: nv.va ?? null } : null,
  };
};

/** Builds the snapshot for the chosen eyes from the prescription's primary test. */
export function powerSnapshot(rx: any, eyes: RxEye[]): RxPowerSnapshot {
  const test = primaryTest(rx?.tests);
  const chosen: RxEye[] = eyes.length ? eyes : ["R", "L"];
  return {
    prescriptionId: String(rx?.id ?? rx?._id ?? ""),
    prescriptionNumber: rx?.prescriptionNumber ?? null,
    patientName: rx?.isForFamilyMember && rx?.patientName ? rx.patientName : rx?.customerName ?? null,
    testType: test?.testType ?? null,
    eyes: chosen,
    right: chosen.includes("R") ? eyePower(test, "right") : null,
    left: chosen.includes("L") ? eyePower(test, "left") : null,
    totalPd: test?.totalPd ?? null,
    lensTypes: Array.isArray(rx?.lensTypes) && rx.lensTypes.length ? rx.lensTypes : null,
  };
}

/** One short line per eye, e.g. "R: −1.00 / −0.50 × 90 · Add +2.00", plus the PD. */
export function powerSnapshotLines(snap: RxPowerSnapshot | null | undefined): string[] {
  if (!snap) return [];
  const out: string[] = [];
  const eye = (label: string, p: RxEyePower | null | undefined) => {
    if (!p) return;
    let text = `${label}: ${powerSummary(p)}`;
    if (p.add) text += ` · Add ${p.add}`;
    if (p.pd) text += ` · PD ${p.pd}`;
    out.push(text);
  };
  eye("R", snap.right);
  eye("L", snap.left);
  if (snap.totalPd) out.push(`PD ${snap.totalPd}`);
  return out;
}

/** The test whose powers represent the prescription: the spectacle Rx, else the first with data. */
export function primaryTest(tests: any[] | undefined | null): any | undefined {
  const list = Array.isArray(tests) ? tests : [];
  return list.find((t) => t?.testType === "SPECTACLE" && (t.rightEyeDv?.sph || t.leftEyeDv?.sph)) || list.find((t) => t?.rightEyeDv?.sph || t?.leftEyeDv?.sph) || list[0];
}

/**
 * True when a test has any reading typed in (power, VA, ADD, PD, prism, BC or DIA).
 * Axis alone does not count: a blank axis box reaches here as 0, and an axis
 * means nothing without a cylinder.
 */
export function testHasDetails(test: any): boolean {
  if (!test) return false;
  const filled = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";
  const eye = (e: any) => !!e && [e.sph, e.cyl, e.va].some(filled);
  return (
    [test.rightEyeDv, test.rightEyeNv, test.leftEyeDv, test.leftEyeNv].some(eye) ||
    ["rightEyeAdd", "leftEyeAdd", "rightEyePd", "leftEyePd", "rightEyePrism", "leftEyePrism",
      "rightEyeBc", "leftEyeBc", "rightEyeDia", "leftEyeDia", "totalPd"].some((k) => filled(test[k]))
  );
}

/** The message shown when a prescription is saved with no readings at all. */
export const RX_DETAILS_REQUIRED = "Enter the prescription details (eye powers) before saving.";

/* ---------- What a power box may hold (Bugs 21 and 22) ---------- */

/** SPH, CYL and ADD: an optional sign, then a number with up to two decimals (+1.25, -0.5, 0, .75). */
export const DIOPTRE_RE = /^[+-]?(\d{1,2}(\.\d{0,2})?|\.\d{1,2})$/;
/** AXIS: a whole number from 0 to 180. */
export const AXIS_RE = /^\d{1,3}$/;
/** PD, BC and DIA: a plain positive number (62, 31.5, 8.6). */
export const MEASURE_RE = /^\d{1,3}(\.\d{0,2})?$/;
/** VA: 6/6, 6/9p, 20/20, N6, N8, 0.5, or the clinical codes CF, HM, PL, NPL. */
export const VA_RE = /^(\d{1,3}\/\d{1,3}\s*[a-z+-]{0,2}|n\s?\d{1,2}|\d(\.\d{1,2})?|cf|hm|pl|npl)$/i;
/** PRISM: a number, optionally followed by Δ and/or a base (BI, BO, BU, BD). */
export const PRISM_RE = /^\d{1,2}(\.\d{0,2})?\s*[Δ∆]?\s*(BI|BO|BU|BD|B)?$/i;

/** A power as the form shows it: +2.50, -1.25, +0.00 (as the reference ERP writes it). */
export function signedPower(n: number): string {
  return (n >= 0 ? "+" : "") + n.toFixed(2);
}

const text = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());
const filledText = (v: unknown) => text(v) !== "";

export interface PowerIssue {
  /** The test field, as the form names it: "rightEyeDv.sph", "leftEyeAdd", "totalPd". */
  field: string;
  message: string;
}

const SIDES = [
  { side: "right", eye: "rightEye", label: "Right eye" },
  { side: "left", eye: "leftEye", label: "Left eye" },
] as const;

/**
 * Everything wrong with the readings of one test. SPH, CYL and AXIS of the distance
 * row are required for every eye that has anything typed in (type 0.00 / 0 when there
 * is no cylinder); every other box must hold a number in the right shape (Bugs 21, 22).
 * Meant for tests that have details (see testHasDetails); an empty test has no issues.
 */
export function powerIssues(test: any): PowerIssue[] {
  const issues: PowerIssue[] = [];
  if (!test || !testHasDetails(test)) return issues;
  const add = (field: string, message: string) => issues.push({ field, message });
  const check = (field: string, value: unknown, re: RegExp, message: string) => {
    if (filledText(value) && !re.test(text(value))) add(field, message);
  };
  const checkAxis = (field: string, value: unknown, label: string) => {
    const v = text(value);
    if (v && !(AXIS_RE.test(v) && Number(v) <= 180)) add(field, `${label} AXIS must be a whole number from 0 to 180.`);
  };

  let anyEye = false;
  for (const { eye, label } of SIDES) {
    const dv = test[`${eye}Dv`] || {};
    const nv = test[`${eye}Nv`] || {};
    const extras = ["Add", "Pd", "Prism", "Bc", "Dia"].map((k) => test[`${eye}${k}`]);
    const touched = [dv.sph, dv.cyl, dv.axis, dv.va, nv.sph, nv.cyl, nv.axis, nv.va, ...extras].some(filledText);
    if (!touched) continue;
    anyEye = true;

    if (!filledText(dv.sph)) add(`${eye}Dv.sph`, `${label} SPH is required (a signed number, e.g. -1.25).`);
    else check(`${eye}Dv.sph`, dv.sph, DIOPTRE_RE, `${label} SPH must be a number with + or - sign (e.g. +1.25 or -0.50).`);
    if (!filledText(dv.cyl)) add(`${eye}Dv.cyl`, `${label} CYL is required (type 0.00 when there is no cylinder).`);
    else check(`${eye}Dv.cyl`, dv.cyl, DIOPTRE_RE, `${label} CYL must be a number with + or - sign (e.g. -0.75).`);
    if (!filledText(dv.axis)) add(`${eye}Dv.axis`, `${label} AXIS is required (0 to 180; type 0 when there is no cylinder).`);
    else checkAxis(`${eye}Dv.axis`, dv.axis, label);
    check(`${eye}Dv.va`, dv.va, VA_RE, `${label} VA should look like 6/6, 6/9 or N6.`);

    check(`${eye}Nv.sph`, nv.sph, DIOPTRE_RE, `${label} near SPH must be a number with + or - sign.`);
    check(`${eye}Nv.cyl`, nv.cyl, DIOPTRE_RE, `${label} near CYL must be a number with + or - sign.`);
    checkAxis(`${eye}Nv.axis`, nv.axis, `${label} near`);
    check(`${eye}Nv.va`, nv.va, VA_RE, `${label} near VA should look like N6, N8 or 6/6.`);

    check(`${eye}Add`, test[`${eye}Add`], DIOPTRE_RE, `${label} ADD must be a number (e.g. +2.00).`);
    check(`${eye}Pd`, test[`${eye}Pd`], MEASURE_RE, `${label} PD must be a number (e.g. 31 or 31.5).`);
    check(`${eye}Prism`, test[`${eye}Prism`], PRISM_RE, `${label} PRISM must be a number, with an optional base (e.g. 2 BI).`);
    check(`${eye}Bc`, test[`${eye}Bc`], MEASURE_RE, `${label} BC must be a number (e.g. 8.6).`);
    check(`${eye}Dia`, test[`${eye}Dia`], MEASURE_RE, `${label} DIA must be a number (e.g. 14.2).`);
  }
  check("totalPd", test.totalPd, MEASURE_RE, "IPD must be a number (e.g. 62).");
  if (!anyEye) add("rightEyeDv.sph", "Enter the eye powers: SPH, CYL and AXIS for at least one eye.");
  return issues;
}

/**
 * The test as it is stored: boxes trimmed, powers written as +1.25 / -0.50,
 * the axis a whole number, empty boxes dropped. Run after powerIssues is empty.
 */
export function normalizeTest<T extends Record<string, any>>(test: T): T {
  const dioptre = (v: unknown) => {
    const s = text(v);
    if (!s) return null;
    const n = parseFloat(s);
    return Number.isFinite(n) ? signedPower(Math.round(n * 100) / 100) : s;
  };
  const axis = (v: unknown) => {
    const s = text(v);
    if (!s) return null;
    const n = parseInt(s, 10);
    return Number.isFinite(n) ? n : s;
  };
  const plain = (v: unknown) => text(v) || null;
  const eye = (e: any) =>
    e && typeof e === "object" ? { ...e, sph: dioptre(e.sph), cyl: dioptre(e.cyl), axis: axis(e.axis), va: plain(e.va) } : e;
  const out: Record<string, any> = { ...test };
  for (const { eye: key } of SIDES) {
    if (out[`${key}Dv`]) out[`${key}Dv`] = eye(out[`${key}Dv`]);
    if (out[`${key}Nv`]) out[`${key}Nv`] = eye(out[`${key}Nv`]);
    if (`${key}Add` in out) out[`${key}Add`] = dioptre(out[`${key}Add`]);
    for (const k of ["Pd", "Prism", "Bc", "Dia"]) if (`${key}${k}` in out) out[`${key}${k}`] = plain(out[`${key}${k}`]);
  }
  if ("totalPd" in out) out.totalPd = plain(out.totalPd);
  return out as T;
}

/** The message shown when a saved test has a bad or missing power box. */
export const RX_POWER_INVALID = "Check the eye powers: ";
