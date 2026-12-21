/**
 * Data a page loaded on the server, handed to its client component (see lib/server/api serverGet and useFetch).
 *
 * The layouts are static (no cookie is read there, so pages that load in the browser stay free to serve), which
 * means the browser decides whether to trust what the server rendered:
 * - `id` is new for every server render. Next.js may show a page again from its router cache (back button, a visit
 *   within staleTimes) with the same props: those are old, so only the first sight of an id counts.
 * - `userId` and `branchId` say whose session and which branch the server used (the cookies). If this browser's
 *   session or branch (localStorage, which every API call uses) differ, the browser loads its own copy.
 */
import { useEffect, useState } from "react";

export interface Served<T> {
  data: T;
  id: string;
  userId: string;
  branchId: string | null;
}

const seen = new Set<string>();

/** Whether `served` can stand (trustServed), decided on the first render; the id counts as seen once that render commits. */
export function useServedFresh(served: Served<unknown> | null | undefined): boolean {
  const [fresh] = useState(() => Boolean(served && trustServed(served)));
  useEffect(() => {
    if (served) seen.add(served.id);
    // Once, for the render that showed it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return fresh;
}

/**
 * For a page that keeps its own state. `data` is what the server rendered the page with: always used for the first
 * render, on the server and in the browser, so the two match. `fresh` says whether it can stand (see trustServed):
 * initialise state from `data`, and skip the first load only when `fresh`.
 */
export function useServed<T>(served: Served<T> | null | undefined): { data: T | null; fresh: boolean } {
  const [data] = useState<T | null>(() => served?.data ?? null);
  const fresh = useServedFresh(served);
  return { data, fresh };
}

/**
 * True when the server's data can stand without asking again: not seen before in this tab, same user and branch.
 * Pure: the render that uses it marks the id as seen once it has committed (useServedFresh), because React may
 * run a component's first render more than once while hydrating a page that suspends.
 */
export function trustServed(served: Served<unknown>): boolean {
  if (typeof window === "undefined" || seen.has(served.id)) return false;
  try {
    const session = JSON.parse(localStorage.getItem("optics_session") || "null");
    if (!session?.user || session.lockPass || String(session.user.id) !== served.userId) return false;
    const branch = JSON.parse(localStorage.getItem("activeBranch") || "null");
    return String(branch?.id ?? "") === String(served.branchId ?? "");
  } catch {
    return false;
  }
}
