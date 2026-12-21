import { cache } from 'react';
import { cookies } from 'next/headers';
import { verifyToken, type SessionUser } from '@/lib/jwt';
import { BRANCH_COOKIE, REPORT_BRANCH_COOKIE, SESSION_COOKIE } from '@/lib/auth/session-cookie';
import type { ApiLocation } from '@/types/location';

/**
 * Who is signed in, for rendering a page on the server: read from the session cookie and checked by signature and
 * expiry only (an optimistic check). Data is never handed out on this alone: serverGet() calls the route code, whose
 * requireAuth() re-reads the account and applies the role rules, exactly as for a request from the browser.
 * Memoised per render, so a layout and its page read the cookie once.
 */
export const getServerSession = cache(async (): Promise<{ token: string; user: SessionUser } | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const user = verifyToken(token);
  return user ? { token, user } : null;
});

/** The branch reports are limited to (ReportBranchScope); '' for all branches. */
export const getServerReportBranch = cache(async (): Promise<string> => (await cookies()).get(REPORT_BRANCH_COOKIE)?.value || '');

/** The branch picked in the header bar, as BranchContext saved it; null for none (the main branch). */
export const getServerBranch = cache(async (): Promise<ApiLocation | null> => {
  const raw = (await cookies()).get(BRANCH_COOKIE)?.value;
  if (!raw) return null;
  try {
    // The browser writes it URI-encoded; Next.js normally decodes cookie values already.
    const branch = JSON.parse(raw.startsWith('%7B') ? decodeURIComponent(raw) : raw);
    return branch && typeof branch === 'object' && branch.id ? (branch as ApiLocation) : null;
  } catch {
    return null;
  }
});
