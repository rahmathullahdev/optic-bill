import { z } from "zod";

/** Why the counted quantity differs from the system quantity. */
export const AUDIT_REASONS = [
  { value: "correction", label: "Count correction" },
  { value: "damage", label: "Damaged / broken" },
  { value: "loss", label: "Lost / stolen" },
  { value: "expired", label: "Expired" },
] as const;

export const auditLineSchema = z.object({
  productId: z.string().min(1),
  counted: z.number().int().min(0).max(1_000_000),
  /** Stock on record when it was counted, so sales made before the count is posted are not undone. */
  system: z.number(),
  reason: z.string().max(20).default("correction"),
  notes: z.string().trim().max(300).default(""),
});
export type AuditLine = z.infer<typeof auditLineSchema>;

/** `post` closes the count: its differences are going into stock. Otherwise it is kept to carry on later. */
export const auditSchema = z.object({
  lines: z.array(auditLineSchema).min(1, "Count at least one product first").max(5000),
  categoryId: z.string().max(80).default("all"),
  post: z.boolean().default(false),
});

/** What is saved for a count, with the totals its list shows. */
export function auditFields({ lines, categoryId, post }: z.infer<typeof auditSchema>, user: { id: string; fullName?: string | null; email?: string | null }) {
  const diffs = lines.map((l) => l.counted - l.system).filter((d) => d !== 0);
  const by = user.fullName || user.email || null;
  return {
    status: post ? "COMPLETED" : "DRAFT",
    categoryId,
    lines: lines.map((l, i) => ({ _key: `l${i}`, ...l })),
    counted: lines.length,
    adjustments: diffs.length,
    shortage: diffs.reduce((s, d) => s - Math.min(0, d), 0),
    excess: diffs.reduce((s, d) => s + Math.max(0, d), 0),
    savedBy: user.id,
    savedByName: by,
    ...(post ? { postedAt: new Date().toISOString(), postedByName: by } : {}),
  };
}

export interface StockAudit {
  id: string; auditNumber: string; status: "DRAFT" | "COMPLETED"; categoryId: string; lines?: AuditLine[];
  counted: number; adjustments: number; shortage: number; excess: number;
  branchName?: string; savedByName?: string | null; postedAt?: string; postedByName?: string | null; createdAt: string; updatedAt: string;
}
