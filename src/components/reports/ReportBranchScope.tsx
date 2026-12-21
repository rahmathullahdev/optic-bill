"use client";

import { ReactNode, useEffect, useState } from "react";
import { Building2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBranches, type BranchesResponse } from "@/hooks/useBranches";
import { readCookie, writeCookie } from "@/lib/cookies-client";
import type { Served } from "@/lib/served";

/** Same name as REPORT_BRANCH_COOKIE in lib/auth/session-cookie.ts. A session cookie: the choice lasts until the browser closes. */
const KEY = "ob_report_branch";

/**
 * Limits every figure inside it to one branch. The choice is kept in a cookie, so it travels with each report
 * request and the server renders the dashboard for it; the content is rebuilt when it changes. Shops with one
 * branch never see it. A page rendered on the server passes the choice it rendered for (`initialBranch`) and the
 * branch list it loaded (`servedBranches`), so the first render matches.
 */
export function ReportBranchScope({ children, initialBranch, servedBranches }: { children: ReactNode; initialBranch?: string; servedBranches?: Served<BranchesResponse> | null }) {
  const { branches, several, isLoading } = useBranches({ served: servedBranches });
  const [branch, setBranch] = useState(() => initialBranch ?? readCookie(KEY) ?? "");
  useEffect(() => {
    // A copy from the router cache may carry an older choice: the cookie has the current one.
    const current = readCookie(KEY) ?? "";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (current !== branch) setBranch(current);
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (isLoading) return null;

  const chosen = several ? branches.find((b) => String(b.id) === branch) : undefined;
  // A branch that no longer exists must not keep limiting reports.
  if (branch && !chosen) writeCookie(KEY, null);
  const choose = (id: string) => {
    writeCookie(KEY, id || null, { session: true });
    setBranch(id);
  };

  return (
    <div className="space-y-3">
      {several && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground print:justify-start">
          <Building2 className="h-4 w-4" />
          <span>Figures for</span>
          <Select value={chosen ? branch : "all"} onValueChange={(v) => choose(!v || v === "all" ? "" : v)}>
            <SelectTrigger id="report-branch" className="w-48"><SelectValue>{chosen?.name || "All branches"}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All branches</SelectItem>
              {branches.map((b) => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}
      <div key={chosen ? branch : "all"}>{children}</div>
    </div>
  );
}
