"use client";

import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";
import type { ApiKey } from "@/lib/auth/api-keys";
import { API_SCOPES, type ApiScope } from "@/lib/auth/api-scopes";

type Row = Omit<ApiKey, "hash">;
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN") : "Never");

/** Keys that let another program, such as a website or an accountant's tool, read the shop's data. */
export function ApiKeysSettings() {
  const { data, refetch } = useFetch<{ data: Row[] }>("/api-keys");
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>([]);
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetchClient<{ data: Row & { key: string } }>("/api-keys", { method: "POST", data: { name, scopes } });
      setMade({ name: res.data.name, key: res.data.key });
      setName("");
      setScopes([]);
      refetch();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not make the key");
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (k: Row) => {
    if (!window.confirm(`Stop the key "${k.name}"? Programs using it lose access at once.`)) return;
    try { await fetchClient(`/api-keys/${k.id}`, { method: "DELETE" }); toast.success(`${k.name} stopped`); refetch(); } catch (err: any) { toast.error(err?.data?.message || err?.message || "Could not stop the key"); }
  };

  return (
    <SettingsSection title="API access" description="Keys that let another program read your data, such as your website or your accountant's tool. A key can never change anything.">
      <div className="space-y-6">
        {made && (
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm dark:bg-emerald-950/30" data-testid="new-key">
            <p className="font-medium">Key for {made.name}. Copy it now; it is not shown again.</p>
            <div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 break-all">{made.key}</code><Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(made.key).then(() => toast.success("Copied"), () => toast.error("Select the key and copy it by hand"))}><Copy className="mr-1 h-4 w-4" />Copy</Button></div>
          </div>
        )}
        <form onSubmit={create} className="space-y-3">
          <Input id="api-key-name" aria-label="What the key is for" className="max-w-sm" placeholder="What it is for, such as Website" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(API_SCOPES) as ApiScope[]).map((s) => (
              <label key={s} className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4" data-testid={`scope-${s}`} checked={scopes.includes(s)} onChange={(e) => setScopes((all) => (e.target.checked ? [...all, s] : all.filter((x) => x !== s)))} />
                <span>{API_SCOPES[s].label}<code className="block text-xs text-muted-foreground break-all">GET {API_SCOPES[s].example}</code></span>
              </label>
            ))}
          </div>
          <Button id="api-key-create" type="submit" disabled={busy || name.trim().length < 2 || !scopes.length}><Plus className="mr-2 h-4 w-4" />Make a key</Button>
        </form>
        <p className="text-sm text-muted-foreground">Send the key with each request in the header <code>Authorization: Bearer your-key</code>. Amounts are in paise.</p>
        {!!data?.data.length && (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Key</TableHead><TableHead>May read</TableHead><TableHead>Made</TableHead><TableHead>Last used</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>
                {data.data.map((k) => (
                  <TableRow key={k.id} data-testid="api-key-row">
                    <TableCell><div className="font-medium">{k.name}</div><code className="text-xs text-muted-foreground">{k.hint}</code></TableCell>
                    <TableCell className="text-sm">{k.scopes.map((s) => API_SCOPES[s]?.label).join(", ")}</TableCell>
                    <TableCell>{day(k.createdAt)}</TableCell><TableCell>{day(k.lastUsedAt)}</TableCell>
                    <TableCell className="text-right">{k.revokedAt ? <Badge variant="outline">Stopped</Badge> : <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => revoke(k)}>Stop</Button>}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
