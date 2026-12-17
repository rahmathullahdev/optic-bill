/**
 * Simple list masters (one `masterItem` document per value), modelled on the
 * Optical CRM masters: Customer Category, Brand, Quality, Tray No, Tax.
 *
 * Each master type has a label, help text and optional seeded defaults that
 * are created the first time the list is read. Shops extend the lists from
 * Settings → Masters; defaults are never re-added once a type has items.
 */

export interface MasterTypeConfig {
  key: string;
  label: string;
  description: string;
  /** Values created on first read when the list is empty */
  defaults?: string[];
  /** Whether items may carry a numeric value (e.g. tax %) */
  hasValue?: boolean;
  valueLabel?: string;
}

export const MASTER_TYPES: MasterTypeConfig[] = [
  {
    key: "customerCategory",
    label: "Customer Category",
    description: "Group customers for pricing, offers and reports (e.g. Regular, VIP, Wholesale).",
    defaults: ["Regular", "VIP", "Wholesale", "Staff", "Insurance / Corporate"],
  },
  {
    key: "brand",
    label: "Brand",
    description: "Brands you stock across all categories. Used as suggestions when entering items.",
  },
  {
    key: "quality",
    label: "Quality",
    description: "Quality grades for lenses and frames (e.g. Standard, Premium).",
    defaults: ["Economy", "Standard", "Premium", "Branded"],
  },
  {
    key: "trayNo",
    label: "Tray No",
    description: "Physical tray / rack numbers used to locate stock in the shop.",
  },
  {
    key: "tax",
    label: "Tax",
    description: "GST rates offered on products. Switch off the ones you no longer use.",
    hasValue: true,
    valueLabel: "Rate %",
    defaults: ["GST 0%|0", "GST 5%|5", "GST 18%|18", "GST 40%|40"],
  },
];

export function masterType(key: string | null | undefined): MasterTypeConfig | undefined {
  return MASTER_TYPES.find((t) => t.key === key);
}

/** Splits a default entry "Label|value" into its parts. */
export function parseDefault(entry: string): { name: string; value?: number } {
  const [name, raw] = entry.split("|");
  const value = raw !== undefined ? Number(raw) : undefined;
  return { name: name.trim(), value: Number.isFinite(value as number) ? value : undefined };
}
