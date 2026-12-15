/**
 * Category ids appear in two forms in this dataset:
 *
 *   - the Sanity document `_id`, e.g. "category.1" (what /api/categories returns)
 *   - the short id, e.g. "1" (what older product documents store in `categoryId`)
 *
 * Use these helpers whenever a category id is compared or queried so both
 * forms are treated as the same category. Safe for client and server code.
 */

export function shortCategoryId(id: string | number | null | undefined): string {
  return String(id ?? "").replace(/^category\./, "");
}

export function longCategoryId(id: string | number | null | undefined): string {
  const short = shortCategoryId(id);
  return short ? `category.${short}` : "";
}

/** Both forms, for a GROQ `categoryId in [$short, $long]` filter. */
export function categoryIdForms(id: string | number | null | undefined): { short: string; long: string } {
  return { short: shortCategoryId(id), long: longCategoryId(id) };
}

export function sameCategoryId(a: string | number | null | undefined, b: string | number | null | undefined): boolean {
  const sa = shortCategoryId(a);
  const sb = shortCategoryId(b);
  return sa !== "" && sa === sb;
}
