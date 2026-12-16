import { z } from 'zod';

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
  prescription: z.object({ title: z.string().trim().max(40), logo: z.boolean(), address: z.boolean(), contact: z.boolean(), va: z.boolean(), lens: z.boolean(), signature: z.boolean() }),
});
export type PrintLayout = z.infer<typeof printLayoutSchema>;

export const DEFAULT_PRINT_LAYOUT: PrintLayout = {
  invoice: { title: '', paper: 'A4', size: 'NORMAL', logo: true, address: true, sku: true, hsn: false, gst: false, power: true, notes: true, signature: false, thanks: 'Thank you for your business!' },
  receipt: { title: '', logo: true, address: true, gst: true, power: true, method: true, thanks: 'Thank you for your business!' },
  prescription: { title: '', logo: true, address: true, contact: true, va: true, lens: true, signature: true },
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

/** The logo is kept in the settings as a small picture, made smaller in the browser first. */
export const LOGO_MAX_CHARS = 150_000;
export const logoSchema = z.string().max(LOGO_MAX_CHARS, 'The logo file is too large').regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/, 'The logo must be a PNG or JPEG picture').nullable();
