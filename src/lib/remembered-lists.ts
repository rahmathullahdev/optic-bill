import { updateRemembered } from "@/lib/api-client";

/**
 * After a save, change the lists the browser remembers (useFetch `instant`, lib/browser-store) so the next view
 * shows the saved record before the server answers. Only lists whose answer is `{ data: Row[] }`.
 */

type Row = { id?: string | number; _id?: string };

const sameId = (a: Row, b: Row) => String(a.id ?? a._id ?? "") === String(b.id ?? b._id ?? "");

/** Replace the row in every remembered list under `endpointPrefix`; a new row goes first in unfiltered lists. */
export function rememberSavedRow(endpointPrefix: string, saved: Row, isNew = false): void {
  updateRemembered(endpointPrefix, (value, endpoint) => {
    if (!Array.isArray(value?.data)) return null;
    const rows: Row[] = value.data;
    if (rows.some((r) => sameId(r, saved))) return { ...value, data: rows.map((r) => (sameId(r, saved) ? { ...r, ...saved } : r)) };
    if (!isNew || /[?&]search=[^&]/.test(endpoint)) return null;
    return { ...value, data: [saved, ...rows] };
  });
}

/** Drop the row from every remembered list under `endpointPrefix`. */
export function rememberRemovedRow(endpointPrefix: string, id: string | number): void {
  updateRemembered(endpointPrefix, (value) => {
    if (!Array.isArray(value?.data)) return null;
    return { ...value, data: (value.data as Row[]).filter((r) => String(r.id ?? r._id ?? "") !== String(id)) };
  });
}
