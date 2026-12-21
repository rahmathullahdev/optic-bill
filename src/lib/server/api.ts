import { randomUUID } from 'node:crypto';
import { getServerBranch, getServerReportBranch, getServerSession } from '@/lib/server/session';
import type { Served } from '@/lib/served';

/**
 * Wraps data loaded on the server (from one or several serverGet calls) for a page's client component. Null without
 * a session, which makes the page load in the browser as before.
 */
export async function envelope<T>(data: T): Promise<Served<T> | null> {
  const session = await getServerSession();
  if (!session) return null;
  const branch = await getServerBranch();
  return { data, id: randomUUID(), userId: session.user.id, branchId: branch?.id ? String(branch.id) : null };
}

/** A route's GET handler, as exported from an app/api/.../route.ts file. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RouteHandler = (req: Request, ctx: any) => Response | Promise<Response>;

/**
 * Loads a page's data on the server by calling the route's own code, with the same headers the browser would send:
 * the signed-in user's token and the branch picked in the header bar. Nothing goes over the network, and the
 * route's checks (account still active, role rules, branch scope) apply unchanged.
 *
 * `endpoint` is the same string the page's client code passes to useFetch (without /api), so the server and the
 * browser load exactly the same thing. Pass the result to useFetch's `served` option. Returns null when there is no session or the route refuses or fails: the page
 * then loads its data in the browser as before, which also shows the error or the lock screen.
 */
export async function serverGet<T>(
  handler: RouteHandler,
  endpoint: string,
  options: { params?: Record<string, string>; report?: boolean } = {}
): Promise<Served<T> | null> {
  const { params, report } = options;
  const session = await getServerSession();
  if (!session) return null;
  const branch = await getServerBranch();
  const headers = new Headers({ authorization: `Bearer ${session.token}` });
  if (branch?.id) headers.set('x-branch-id', String(branch.id));
  // Like the browser (api-client sessionHeaders): report figures are limited to the chosen report branch.
  const reportBranch = await getServerReportBranch();
  if (reportBranch && (report || /^\/?(reports|exports|accounts)\//.test(endpoint))) headers.set('x-report-branch', reportBranch);
  const path = `/api${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  try {
    const res = await handler(new Request(new URL(path, 'http://localhost'), { headers }), {
      params: Promise.resolve(params ?? {}),
    });
    if (!res.ok) return null;
    return envelope<T>((await res.json()) as T);
  } catch (error) {
    console.error(`[serverGet] ${path} failed:`, error);
    return null;
  }
}
