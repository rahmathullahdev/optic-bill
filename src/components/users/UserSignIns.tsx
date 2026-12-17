"use client";

import Link from "next/link";
import { useFetch } from "@/hooks/useApi";

interface SignIn { id: string; timestamp: string; result: string; details?: string | null; ipAddress?: string | null; device?: string | null }

/** "Chrome on Windows" from a browser's long description of itself. */
function deviceName(agent?: string | null): string {
  if (!agent) return "Unknown device";
  const browser = [["Edg", "Edge"], ["OPR", "Opera"], ["Firefox", "Firefox"], ["Chrome", "Chrome"], ["Safari", "Safari"]].find(([key]) => agent.includes(key))?.[1];
  const system = [["Android", "Android"], ["iPhone", "iPhone"], ["iPad", "iPad"], ["Windows", "Windows"], ["Mac OS", "Mac"], ["Linux", "Linux"]].find(([key]) => agent.includes(key))?.[1];
  return browser && system ? `${browser} on ${system}` : browser || system || agent.slice(0, 40);
}

/** The last sign-ins of one user, from the audit log. */
export function UserSignIns({ userId }: { userId: string | number }) {
  const { data, isLoading, error } = useFetch<{ data: SignIn[]; meta: { totalRecords: number } }>(`/audit-logs?module=AUTH&userId=${encodeURIComponent(String(userId))}&page=1&limit=5`);
  const rows = data?.data || [];

  return (
    <div className="bg-card rounded-lg border border-border shadow-sm p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="font-medium">Recent Sign-ins</h3>
        {rows.length > 0 && <Link href="/audit-logs" className="text-sm text-primary hover:underline">Audit log</Link>}
      </div>
      <div className="space-y-4">
        {rows.map((r) => (
          <div key={r.id} data-testid="sign-in-row" className="flex items-start gap-4 pb-4 border-b border-border last:border-0 last:pb-0">
            <div className={`h-2 w-2 mt-2 shrink-0 rounded-full ${r.result === "SUCCESS" ? "bg-green-500" : "bg-destructive"}`} />
            <div className="min-w-0">
              <p className="text-sm font-medium">{r.result === "SUCCESS" ? "Signed in" : r.details || "Sign-in failed"}</p>
              <p className="text-xs text-muted-foreground">{deviceName(r.device)}{r.ipAddress ? `, IP ${r.ipAddress}` : ""}</p>
            </div>
            <div className="ml-auto text-right text-xs text-muted-foreground">{new Date(r.timestamp).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}</div>
          </div>
        ))}
        {!rows.length && <p className="text-sm text-muted-foreground">{isLoading ? "Loading..." : error ? "Could not load the sign-ins." : "No sign-ins recorded yet."}</p>}
      </div>
    </div>
  );
}
