/**
 * Pre-seeded master data for the optical catalogue.
 *
 * Modelled on the Optical CRM structure (india.opticalcrm.com):
 *
 *   Category  →  attribute definitions  →  dropdown option values
 *   (Frame)      (Color, Shape, …)          (Black, Round, …)
 *
 * Products of a category pick their values from these lists, so the lists
 * must exist before products can be entered. Each entry here becomes one
 * `productAttribute` document in Sanity (see scripts/seed-master-data.ts).
 *
 * Values were curated from the demo system: duplicates, typos and test data
 * (e.g. "Reactangle", "pLASTIC", "ttt") were dropped, casing normalised, and
 * obvious gaps filled. Shops extend the lists from Settings → Product
 * Attributes; the seed never removes what they add.
 */

export type MasterInputType = "SELECT" | "TEXT" | "NUMBER" | "BOOLEAN";

export interface MasterAttribute {
  /** camelCase key stored on product.attributes */
  name: string;
  /** Label shown in forms */
  label: string;
  inputType: MasterInputType;
  isRequired?: boolean;
  /** Dropdown values (SELECT only) */
  options?: string[];
}

export interface MasterCategory {
  /** Sanity `_id` of the category document, e.g. "category.1" */
  categoryId: string;
  /** Name of the category (for display/verification only) */
  categoryName: string;
  attributes: MasterAttribute[];
}

/* ---------- helpers for generated numeric ranges ---------- */

/** "+0.25", "-1.50" … in 0.25 steps, inclusive, always signed with 2 decimals */
function dioptreRange(from: number, to: number, step = 0.25): string[] {
  const out: string[] = [];
  for (let v = from; v <= to + 1e-9; v += step) {
    const n = Math.round(v * 100) / 100;
    const sign = n > 0 ? "+" : n < 0 ? "-" : "";
    out.push(`${sign}${Math.abs(n).toFixed(2)}`);
  }
  return out;
}

function intRange(from: number, to: number, step = 1): string[] {
  const out: string[] = [];
  for (let v = from; v <= to; v += step) out.push(String(v));
  return out;
}

/* ---------- shared value lists ---------- */

const GENDER = ["Male", "Female", "Unisex", "Kids"];

const FRAME_COLORS = [
  "Black",
  "Matte Black",
  "Glossy Black",
  "Brown",
  "Tortoise",
  "Blue",
  "Navy Blue",
  "Matte Blue",
  "Transparent Blue",
  "Grey",
  "Transparent Grey",
  "Gunmetal",
  "Silver",
  "Gold",
  "Rose Gold",
  "Copper",
  "Green",
  "Red",
  "Maroon",
  "Pink",
  "White",
  "Transparent",
  "Black / Gold",
  "Black / Silver",
  "Black / Red",
  "Black / Blue",
  "Brown / Gold",
  "Multicolour",
];

/** Eye (lens) size in mm — the first number of the 52 □ 18 140 marking */
const EYE_SIZE = intRange(40, 62);

/** Bridge width in mm — the second number of the marking */
const BRIDGE_SIZE = intRange(12, 24);

/** Temple length in mm — the third number of the marking */
const TEMPLE_LENGTH = ["125", "130", "135", "138", "140", "142", "145", "148", "150", "155"];

const FRAME_TYPES = ["Full Rim", "Half Rim", "Rimless"];

const FRAME_SHAPES = [
  "Rectangle",
  "Square",
  "Round",
  "Oval",
  "Aviator",
  "Cat Eye",
  "Wayfarer",
  "Hexagon",
  "Browline",
  "Geometric",
  "Wrap",
];

const FRAME_MATERIALS = [
  "Metal",
  "Stainless Steel",
  "Titanium",
  "Plastic",
  "Acetate",
  "TR90",
  "Shell",
  "Metal + Plastic",
  "Wood",
];

const FRAME_BRANDS = [
  "Ray-Ban",
  "Oakley",
  "Carrera",
  "Gucci",
  "Prada",
  "Vogue",
  "Fastrack",
  "Titan",
  "Lenskart",
  "Vincent Chase",
  "John Jacobs",
  "Idee",
  "Police",
  "Tommy Hilfiger",
  "J.F. Rey",
  "Local / Unbranded",
];

/* ---------- base categories ---------- */

export interface BaseCategory {
  /** Sanity `_id` — fixed so products and attributes can reference it forever */
  _id: string;
  /** Short id kept for backwards compatibility with older product documents */
  id: string;
  name: string;
  description: string;
}

/**
 * The seven built-in product categories, mirroring the Optical CRM demo.
 * They are system records: the seed creates them if missing and marks them
 * `isSystem: true`, and the API refuses to delete or rename them.
 */
export const BASE_CATEGORIES: BaseCategory[] = [
  { _id: "category.1", id: "1", name: "Frame", description: "Spectacle frames (full rim, half rim, rimless)" },
  { _id: "category.2", id: "2", name: "Sunglasses", description: "Sunglasses and power sunglasses" },
  { _id: "category.3", id: "3", name: "Lens", description: "Spectacle lenses — single vision, bifocal, progressive" },
  { _id: "category.4", id: "4", name: "Contact Lens", description: "Soft, toric, multifocal and cosmetic contact lenses" },
  { _id: "category.5", id: "5", name: "Solution", description: "Contact lens solutions, drops and cases" },
  { _id: "category.6", id: "6", name: "Other", description: "Accessories, eye drops, fees and other chargeable items" },
  { _id: "category.7", id: "7", name: "Non-Chargeable", description: "Free replacements, warranty items and service costs" },
];

/* ---------- categories ---------- */

export const OPTICAL_MASTER_DATA: MasterCategory[] = [
  {
    categoryId: "category.1",
    categoryName: "Frame",
    attributes: [
      { name: "brand", label: "Brand", inputType: "SELECT", options: FRAME_BRANDS },
      { name: "gender", label: "Gender", inputType: "SELECT", options: GENDER },
      { name: "color", label: "Color", inputType: "SELECT", isRequired: true, options: FRAME_COLORS },
      { name: "size", label: "Size (Eye, mm)", inputType: "SELECT", options: EYE_SIZE },
      { name: "frameType", label: "Type", inputType: "SELECT", options: FRAME_TYPES },
      { name: "shape", label: "Shape", inputType: "SELECT", options: FRAME_SHAPES },
      { name: "material", label: "Material", inputType: "SELECT", options: FRAME_MATERIALS },
      { name: "templeLength", label: "Temple Length (mm)", inputType: "SELECT", options: TEMPLE_LENGTH },
      { name: "bridgeSize", label: "Bridge Size (mm)", inputType: "SELECT", options: BRIDGE_SIZE },
      { name: "modelNumber", label: "Model Number", inputType: "TEXT" },
    ],
  },

  {
    categoryId: "category.2",
    categoryName: "Sunglasses",
    attributes: [
      { name: "brand", label: "Brand", inputType: "SELECT", options: FRAME_BRANDS },
      { name: "gender", label: "Gender", inputType: "SELECT", options: GENDER },
      { name: "color", label: "Frame Color", inputType: "SELECT", isRequired: true, options: FRAME_COLORS },
      {
        name: "lensColor",
        label: "Lens Color",
        inputType: "SELECT",
        options: ["Black", "Grey", "Brown", "Green", "Blue", "Gradient", "Mirror Silver", "Mirror Blue", "Mirror Gold", "Yellow", "Pink"],
      },
      {
        name: "lensType",
        label: "Lens Type",
        inputType: "SELECT",
        options: ["Tinted", "Polarized", "Mirrored", "Photochromic", "Gradient", "Power Sunglass"],
      },
      { name: "size", label: "Size (Eye, mm)", inputType: "SELECT", options: EYE_SIZE },
      { name: "frameType", label: "Type", inputType: "SELECT", options: FRAME_TYPES },
      { name: "shape", label: "Shape", inputType: "SELECT", options: FRAME_SHAPES },
      { name: "material", label: "Material", inputType: "SELECT", options: FRAME_MATERIALS },
      { name: "templeLength", label: "Temple Length (mm)", inputType: "SELECT", options: TEMPLE_LENGTH },
      { name: "bridgeSize", label: "Bridge Size (mm)", inputType: "SELECT", options: BRIDGE_SIZE },
      { name: "modelNumber", label: "Model Number", inputType: "TEXT" },
    ],
  },

  {
    categoryId: "category.3",
    categoryName: "Lens",
    attributes: [
      {
        name: "brand",
        label: "Brand",
        inputType: "SELECT",
        options: ["Essilor", "Zeiss", "Hoya", "Kodak", "Crizal", "Varilux", "Prime", "Vistaar", "Bausch & Lomb", "Rodenstock", "Local / Unbranded"],
      },
      {
        name: "design",
        label: "Design",
        inputType: "SELECT",
        isRequired: true,
        options: ["Single Vision", "Bifocal (KT)", "Bifocal (D-Seg)", "Progressive", "Office / Occupational", "High Cylinder", "Super High Cylinder", "Digital Single Vision"],
      },
      {
        name: "material",
        label: "Material",
        inputType: "SELECT",
        options: ["CR-39 (Plastic)", "Polycarbonate", "Trivex", "Hi-Index", "Mineral Glass", "Photochromic"],
      },
      {
        name: "index",
        label: "Index",
        inputType: "SELECT",
        options: ["1.50", "1.53", "1.56", "1.59", "1.60", "1.61", "1.67", "1.74", "1.80"],
      },
      {
        name: "coating",
        label: "Coating",
        inputType: "SELECT",
        options: [
          "Uncoated",
          "Hard Coat (HC)",
          "Hard Multi Coat (HMC)",
          "Anti-Reflective (ARC)",
          "Blue Cut",
          "Blue Cut + ARC",
          "UV Protection",
          "Photo Grey (PG)",
          "Photo Grey + ARC",
          "Crizal",
          "Crizal Easy",
          "Crizal Easy Pro",
          "Crizal Sapphire",
          "Anti-Fog",
        ],
      },
      {
        name: "color",
        label: "Color / Tint",
        inputType: "SELECT",
        options: ["Clear", "Photochromic Grey", "Photochromic Brown", "Transitions Grey", "Transitions Brown", "Transitions Green", "Grey Tint", "Brown Tint", "Green Tint", "Blue Tint", "Pink Tint"],
      },
      { name: "quality", label: "Quality", inputType: "SELECT", options: ["Standard", "Premium", "Branded"] },
      // Stock-lens powers (for ready/stock lenses sold by power, like the
      // demo's "Lens Number Range"). Leave blank for Rx (custom) lenses.
      { name: "sphere", label: "Sphere (SPH)", inputType: "SELECT", options: dioptreRange(-10, 10) },
      { name: "cylinder", label: "Cylinder (CYL)", inputType: "SELECT", options: dioptreRange(-6, 6) },
      { name: "axis", label: "Axis", inputType: "SELECT", options: intRange(0, 180, 1) },
      { name: "addition", label: "Addition (ADD)", inputType: "SELECT", options: dioptreRange(0.75, 3.5) },
      { name: "diameter", label: "Diameter (mm)", inputType: "SELECT", options: ["65", "70", "75", "80"] },
    ],
  },

  {
    categoryId: "category.4",
    categoryName: "Contact Lens",
    attributes: [
      {
        name: "brand",
        label: "Brand",
        inputType: "SELECT",
        options: ["Bausch & Lomb", "Alcon", "Air Optix", "Acuvue", "CooperVision", "FreshLook", "Bella", "Amara", "Aqualens", "Purecon", "Celebration"],
      },
      {
        name: "lensType",
        label: "Type",
        inputType: "SELECT",
        isRequired: true,
        options: ["Spherical", "Toric (Astigmatism)", "Multifocal", "Cosmetic / Colour", "Cosmetic Power"],
      },
      {
        name: "modality",
        label: "Modality",
        inputType: "SELECT",
        isRequired: true,
        options: ["Daily Disposable", "Bi-weekly", "Monthly", "Quarterly", "Half-yearly", "Yearly"],
      },
      { name: "material", label: "Material", inputType: "SELECT", options: ["Hydrogel", "Silicone Hydrogel", "RGP (Rigid)"] },
      {
        name: "color",
        label: "Color",
        inputType: "SELECT",
        options: [
          "Clear",
          "Grey",
          "Blue",
          "Green",
          "Brown",
          "Hazel",
          "Honey",
          "Turquoise",
          "Violet",
          "Pure Hazel",
          "Sterling Grey",
          "Brilliant Blue",
          "Gemstone Green",
          "Agate Brown",
          "Almond Brown",
          "Ash Brown",
          "Cool Grey",
          "Emerald Green",
          "Charcoal Grey",
          "Diamond Brown",
        ],
      },
      { name: "baseCurve", label: "Base Curve (BC)", inputType: "SELECT", options: ["8.3", "8.4", "8.5", "8.6", "8.7", "8.8", "9.0"] },
      { name: "diameter", label: "Diameter (DIA)", inputType: "SELECT", options: ["13.8", "14.0", "14.1", "14.2", "14.3", "14.5"] },
      { name: "waterContent", label: "Water Content (WC)", inputType: "SELECT", options: ["33%", "38%", "42%", "45%", "46%", "55%", "58%"] },
      { name: "packSize", label: "Pack Size (lenses)", inputType: "SELECT", options: ["1", "2", "3", "5", "6", "10", "30", "90"] },
      { name: "sphere", label: "Power (SPH)", inputType: "SELECT", options: dioptreRange(-12, 8) },
      { name: "cylinder", label: "Cylinder (CYL)", inputType: "SELECT", options: ["-0.75", "-1.25", "-1.75", "-2.25", "-2.75"] },
      { name: "axis", label: "Axis", inputType: "SELECT", options: intRange(10, 180, 10) },
      { name: "addition", label: "Addition (ADD)", inputType: "SELECT", options: ["Low", "Medium", "High", ...dioptreRange(0.75, 2.5)] },
      { name: "validityDays", label: "Validity (days after opening)", inputType: "NUMBER" },
      { name: "expiryDate", label: "Expiry Date", inputType: "TEXT" },
    ],
  },

  {
    categoryId: "category.5",
    categoryName: "Solution",
    attributes: [
      {
        name: "brand",
        label: "Brand",
        inputType: "SELECT",
        options: ["Bausch & Lomb", "ReNu", "Biotrue", "Alcon", "Opti-Free", "Aqualens", "Purecon", "Lensmate", "Local / Unbranded"],
      },
      {
        name: "solutionType",
        label: "Type",
        inputType: "SELECT",
        isRequired: true,
        options: ["Multi-purpose Solution", "Saline Solution", "Hydrogen Peroxide", "Rewetting / Lubricating Drops", "Protein Remover", "Lens Case"],
      },
      {
        name: "volume",
        label: "Volume / Variant",
        inputType: "SELECT",
        isRequired: true,
        options: ["30 ml", "60 ml", "100 ml", "120 ml", "240 ml", "300 ml", "360 ml", "500 ml"],
      },
      { name: "packingType", label: "Packing Type", inputType: "SELECT", options: ["Single", "Twin Pack", "3 Pack", "5 Pack", "Travel Kit", "Combo with Case"] },
      { name: "expiryDate", label: "Expiry Date", inputType: "TEXT" },
    ],
  },

  {
    categoryId: "category.6",
    categoryName: "Other",
    attributes: [
      {
        name: "itemType",
        label: "Type",
        inputType: "SELECT",
        isRequired: true,
        options: [
          "Spectacle Case",
          "Cleaning Cloth",
          "Cleaning Spray",
          "Spectacle Chain / Cord",
          "Nose Pads",
          "Screws / Spare Parts",
          "Reading Glasses",
          "Eye Drops",
          "Eye Vitamins",
          "Consultation Fee",
          "Eye Test Fee",
          "Repair / Service Charge",
          "Courier Charge",
          "Gift Voucher",
        ],
      },
      { name: "brand", label: "Brand", inputType: "TEXT" },
      { name: "color", label: "Color", inputType: "TEXT" },
      { name: "size", label: "Size / Variant", inputType: "TEXT" },
    ],
  },

  {
    categoryId: "category.7",
    categoryName: "Non-Chargeable",
    attributes: [
      {
        name: "itemType",
        label: "Type",
        inputType: "SELECT",
        isRequired: true,
        options: [
          "Replacement Frame",
          "Replacement Lens",
          "Warranty Replacement",
          "Service Cost",
          "Free Case",
          "Free Cloth",
          "Free Solution Sample",
          "Free Trial Contact Lens",
          "Promotional Gift",
        ],
      },
      { name: "material", label: "Material", inputType: "SELECT", options: FRAME_MATERIALS },
      { name: "color", label: "Color", inputType: "SELECT", options: FRAME_COLORS },
      { name: "size", label: "Size", inputType: "TEXT" },
    ],
  },
];

/** Deterministic Sanity _id for an attribute definition, so re-seeding is idempotent. */
export function masterAttributeDocId(categoryId: string, attrName: string): string {
  return `productAttribute.${categoryId.replace(/^category\./, "")}.${attrName}`;
}
