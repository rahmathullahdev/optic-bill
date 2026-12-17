import { z } from 'zod';

/** Frame fitting ("wearing") measurements the lab needs to centre a lens, mostly for progressives. Safe to import in the browser. */
export const WEARING_EYE_FIELDS = [
  { key: 'pd', label: 'PD', unit: 'mm', max: 50 },
  { key: 'fittingHeight', label: 'Fitting height', unit: 'mm', max: 60 },
  { key: 'vertex', label: 'Vertex distance', unit: 'mm', max: 30 },
] as const;
export const WEARING_FRAME_FIELDS = [
  { key: 'tilt', label: 'Pantoscopic tilt', unit: '°', max: 45 },
  { key: 'wrap', label: 'Face form (wrap)', unit: '°', max: 45 },
  { key: 'a', label: 'A (lens width)', unit: 'mm', max: 90 },
  { key: 'b', label: 'B (lens height)', unit: 'mm', max: 90 },
  { key: 'dbl', label: 'Bridge (DBL)', unit: 'mm', max: 40 },
] as const;

type EyeKey = (typeof WEARING_EYE_FIELDS)[number]['key'];
type FrameKey = (typeof WEARING_FRAME_FIELDS)[number]['key'];
export type WearingEye = Partial<Record<EyeKey, number | null>>;
export type Wearing = Partial<Record<FrameKey, number | null>> & { right?: WearingEye | null; left?: WearingEye | null; note?: string | null };

type Fields = readonly { key: string; label: string; max: number }[];
const numbers = (fields: Fields) => Object.fromEntries(fields.map((f) => [f.key, z.number().positive(`${f.label} must be above zero`).max(f.max, `${f.label} can be at most ${f.max}`).nullish()]));
export const wearingSchema = z.object({
  right: z.object(numbers(WEARING_EYE_FIELDS)).nullish(),
  left: z.object(numbers(WEARING_EYE_FIELDS)).nullish(),
  ...numbers(WEARING_FRAME_FIELDS),
  note: z.string().trim().max(200).nullish(),
});

/** Only what was filled in, or null when nothing was. */
export function tidyWearing(input: unknown): Wearing | null {
  const given = (input || {}) as Record<string, any>;
  const filled = (source: Record<string, any> | null | undefined, fields: Fields) => Object.fromEntries(fields.filter((f) => Number(source?.[f.key]) > 0).map((f) => [f.key, Number(source![f.key])]));
  const right = filled(given.right, WEARING_EYE_FIELDS);
  const left = filled(given.left, WEARING_EYE_FIELDS);
  const note = String(given.note || '').trim();
  const out = { ...(Object.keys(right).length ? { right } : {}), ...(Object.keys(left).length ? { left } : {}), ...filled(given, WEARING_FRAME_FIELDS), ...(note ? { note } : {}) };
  return Object.keys(out).length ? (out as Wearing) : null;
}

/** Short lines for screens: one per eye, one for the frame, one for the note. */
export function wearingLines(wearing: Wearing | null | undefined): string[] {
  if (!wearing) return [];
  const eye = (name: string, values?: WearingEye | null) => {
    const parts = WEARING_EYE_FIELDS.filter((f) => values?.[f.key]).map((f) => `${f.label} ${values![f.key]}`);
    return parts.length ? [`${name}: ${parts.join(', ')}`] : [];
  };
  const frame = WEARING_FRAME_FIELDS.filter((f) => wearing[f.key]).map((f) => `${f.label} ${wearing[f.key]}${f.unit === '°' ? '°' : ''}`);
  return [...eye('R', wearing.right), ...eye('L', wearing.left), ...(frame.length ? [frame.join(', ')] : []), ...(wearing.note ? [wearing.note] : [])];
}
