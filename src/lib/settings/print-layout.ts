import { z } from 'zod';

/** Paper the prescription can be printed on (as in the reference ERP), in mm. Height 0 is roll
 *  paper: the page is as long as the prescription. */
export const RX_PAPERS = {
  A4: { label: 'A4', w: 210, h: 297 },
  A5: { label: 'A5', w: 148, h: 210 },
  A5_LANDSCAPE: { label: 'A5 horizontal', w: 210, h: 148 },
  A6: { label: 'A6', w: 105, h: 148 },
  ROLL_58: { label: '58 mm roll', w: 58, h: 0 },
  ROLL_79: { label: '79 mm roll', w: 79, h: 0 },
  ROLL_90: { label: '90 mm roll', w: 90, h: 0 },
  ROLL_110: { label: '110 mm roll', w: 110, h: 0 },
  CUSTOM: { label: 'Custom size', w: 0, h: 0 },
} as const;
export type RxPaperCode = keyof typeof RX_PAPERS;
const RX_PAPER_CODES = Object.keys(RX_PAPERS) as [RxPaperCode, ...RxPaperCode[]];
/** The margin that suits a paper, filled in when the shop picks it. */
export const rxDefaultMargin = (code: RxPaperCode) => (code.startsWith('ROLL_') ? 2 : code === 'A6' ? 5 : 10);
const mm = (min: number, max: number, what: string) => z.number({ message: `${what} must be a number` }).min(min, `${what} must be at least ${min} mm`).max(max, `${what} can be at most ${max} mm`);

/** What each printed page shows. The defaults are the pages as they were before the shop could choose. */
export const printLayoutSchema = z.object({
  invoice: z.object({
    title: z.string().trim().max(40),
    paper: z.enum(['A4', 'A5']),
    size: z.enum(['SMALL', 'NORMAL', 'LARGE']),
    logo: z.boolean(), address: z.boolean(), sku: z.boolean(), hsn: z.boolean(), gst: z.boolean(), power: z.boolean(), notes: z.boolean(), signature: z.boolean(),
    thanks: z.string().trim().max(120),
  }),
  receipt: z.object({ title: z.string().trim().max(40), logo: z.boolean(), address: z.boolean(), gst: z.boolean(), power: z.boolean(), method: z.boolean(), thanks: z.string().trim().max(120) }),
  prescription: z.object({
    title: z.string().trim().max(40), logo: z.boolean(), address: z.boolean(), contact: z.boolean(), va: z.boolean(), lens: z.boolean(), signature: z.boolean(),
    paper: z.enum(RX_PAPER_CODES),
    /** Used when paper is CUSTOM. Height 0 = roll paper. */
    paperWidth: mm(40, 420, 'Paper width'),
    paperHeight: mm(0, 600, 'Paper height').refine((v) => v === 0 || v >= 40, 'Paper height must be 0 (roll) or at least 40 mm'),
    marginLeft: mm(0, 30, 'Left margin'), marginTop: mm(0, 30, 'Top margin'), marginRight: mm(0, 30, 'Right margin'),
    cardWidth: mm(40, 190, 'Card width'), cardHeight: mm(25, 277, 'Card height'),
  }),
});
export type PrintLayout = z.infer<typeof printLayoutSchema>;

export const DEFAULT_PRINT_LAYOUT: PrintLayout = {
  invoice: { title: '', paper: 'A4', size: 'NORMAL', logo: true, address: true, sku: true, hsn: false, gst: false, power: true, notes: true, signature: false, thanks: 'Thank you for your business!' },
  receipt: { title: '', logo: true, address: true, gst: true, power: true, method: true, thanks: 'Thank you for your business!' },
  prescription: {
    title: '', logo: true, address: true, contact: true, va: true, lens: true, signature: true,
    paper: 'A4', paperWidth: 210, paperHeight: 297, marginLeft: 10, marginTop: 10, marginRight: 10, cardWidth: 90, cardHeight: 56,
  },
};

/** The shop's choices over the defaults, so an option added later has a value. */
export function printLayoutOf(settings: { printLayout?: unknown } | null | undefined): PrintLayout {
  const saved = (settings?.printLayout || {}) as Partial<PrintLayout>;
  return {
    invoice: { ...DEFAULT_PRINT_LAYOUT.invoice, ...saved.invoice },
    receipt: { ...DEFAULT_PRINT_LAYOUT.receipt, ...saved.receipt },
    prescription: { ...DEFAULT_PRINT_LAYOUT.prescription, ...saved.prescription },
  };
}

/** The size a prescription prints at, in mm. h 0 = roll paper (as long as the content).
 *  compact: too narrow for both eyes side by side, so the eyes are stacked. */
export interface RxPaper { code: RxPaperCode; w: number; h: number; left: number; top: number; right: number; compact: boolean }

const within = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && v >= min && v <= max ? v : fallback);

/** The paper of the shop's prescription layout, or another paper picked for one print. */
export function rxPaperOf(layout: PrintLayout['prescription'], code: RxPaperCode = layout.paper): RxPaper {
  const known = RX_PAPERS[code] ? code : 'A4';
  const custom = known === 'CUSTOM';
  const w = custom ? within(layout.paperWidth, 40, 420, 210) : RX_PAPERS[known].w;
  const hRaw = custom ? within(layout.paperHeight, 0, 600, 297) : RX_PAPERS[known].h;
  const h = hRaw && hRaw < 40 ? 0 : hRaw;
  const left = within(layout.marginLeft, 0, 30, 10), top = within(layout.marginTop, 0, 30, 10), right = within(layout.marginRight, 0, 30, 10);
  return { code: known, w, h, left, top, right, compact: w - left - right < 115 };
}

/** The logo is kept in the settings as a small picture, made smaller in the browser first. */
export const LOGO_MAX_CHARS = 150_000;
export const logoSchema = z.string().max(LOGO_MAX_CHARS, 'The logo file is too large').regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/, 'The logo must be a PNG or JPEG picture').nullable();
