"use client";

import { ReactNode, useState } from "react";
import { Building2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBranches } from "@/hooks/useBranches";

const KEY = "reportBranch";

/**
 * Limits every figure inside it to one branch. The choice travels with each
 * report request, and the content is rebuilt when it changes. Shops with one
 * branch never see it.
 */
export function ReportBranchScope({ children }: { children: ReactNode }) {
  const { branches, several, isLoading } = useBranches();
  const [branch, setBranch] = useState(() => (typeof window === "undefined" ? "" : sessionStorage.getItem(KEY) || ""));
  if (isLoading) return null;

  const chosen = several ? branches.find((b) => String(b.id) === branch) : undefined;
  // A branch that no longer exists must not keep limiting reports.
  if (branch && !chosen) sessionStorage.removeItem(KEY);
  const choose = (id: string) => {
    if (id) sessionStorage.setItem(KEY, id);
    else sessionStorage.removeItem(KEY);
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
