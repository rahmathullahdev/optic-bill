/**
 * Server-side paging for list endpoints.
 *
 * Pages are 0-based to match the list screens' URL state. When neither
 * `page` nor `limit` is given the whole list is returned (older callers
 * and pickers rely on this), but the response still carries `meta.total`.
 */

export interface Paging {
  page: number;
  limit: number;
  offset: number;
  /** false when the caller did not ask for a page: return everything */
  enabled: boolean;
}

export const MAX_PAGE_SIZE = 5000;

export function parsePaging(searchParams: URLSearchParams, defaultLimit = 50): Paging {
  const hasPage = searchParams.has('page');
  const hasLimit = searchParams.has('limit');
  const page = Math.max(0, parseInt(searchParams.get('page') || '0', 10) || 0);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(searchParams.get('limit') || String(defaultLimit), 10) || defaultLimit));
  return { page, limit, offset: page * limit, enabled: hasPage || hasLimit };
}

/** GROQ slice for a paging spec, e.g. "[0...50]"; empty when paging is off. */
export function groqSlice(p: Paging): string {
  return p.enabled ? `[${p.offset}...${p.offset + p.limit}]` : '';
}

export interface PagedMeta {
  total: number;
  page: number;
  limit: number;
  pageCount: number;
}

export function pagedMeta(total: number, p: Paging): PagedMeta {
  const limit = p.enabled ? p.limit : Math.max(1, total);
  return { total, page: p.enabled ? p.page : 0, limit, pageCount: Math.max(1, Math.ceil(total / limit)) };
}

/**
 * Builds a GROQ `order(...)` clause from a "field-dir" sort key, restricted
 * to the given allow-list so callers cannot inject arbitrary expressions.
 */
export function groqOrder(sort: string | null, allowed: Record<string, string>, fallback: string): string {
  if (!sort) return `order(${fallback})`;
  const [field, dir] = sort.split('-');
  const expr = allowed[field];
  if (!expr) return `order(${fallback})`;
  return `order(${expr} ${dir === 'asc' ? 'asc' : 'desc'})`;
}
