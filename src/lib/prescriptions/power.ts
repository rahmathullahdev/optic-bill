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
