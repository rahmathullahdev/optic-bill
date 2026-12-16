"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageContainer } from "@/components/layout/PageContainer";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Pencil, Trash2, Check, X, Loader2, ListChecks } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MASTER_TYPES, masterType } from "@/lib/master-data/masters";
import { ApiMasterItem, MasterService } from "@/services/master.service";

/** "16 Dec 2026, System Admin" for the created and updated columns. */
const stamp = (at?: string, by?: string) =>
  [at ? new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "", by].filter(Boolean).join(", ") || "—";

function MastersSettings() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const typeKey = masterType(searchParams.get("type"))?.key || MASTER_TYPES[0].key;
  const config = masterType(typeKey)!;

  const [items, setItems] = useState<ApiMasterItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [newValue, setNewValue] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editValue, setEditValue] = useState("");

  const load = async () => {
    setIsLoading(true);
    try {
      setItems(await MasterService.list(typeKey, true));
    } catch (err: any) {
      toast.error(err?.message || "Failed to load");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setIsLoading(true);
      MasterService.list(typeKey, true)
        .then((data) => active && setItems(data))
        .catch((err) => toast.error(err?.message || "Failed to load"))
        .finally(() => active && setIsLoading(false));
    });
    return () => {
      active = false;
    };
  }, [typeKey]);

  const handleAdd = async () => {
    if (!newName.trim()) return;
    setIsAdding(true);
    try {
      await MasterService.create(typeKey, { name: newName.trim(), value: config.hasValue ? newValue : undefined });
      setNewName("");
      setNewValue("");
      toast.success("Added");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Failed to add");
    } finally {
      setIsAdding(false);
    }
  };

  const startEdit = (item: ApiMasterItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditValue(item.value !== undefined && item.value !== null ? String(item.value) : "");
  };

  const saveEdit = async () => {
    if (!editingId) return;
    try {
      await MasterService.update(typeKey, editingId, { name: editName.trim(), ...(config.hasValue ? { value: editValue === "" ? undefined : Number(editValue) } : {}) });
      setEditingId(null);
      toast.success("Saved");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save");
    }
  };

  const toggleActive = async (item: ApiMasterItem) => {
    try {
      await MasterService.update(typeKey, item.id, { isActive: !(item.isActive !== false) });
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Failed to update");
    }
  };

  const remove = async (item: ApiMasterItem) => {
    if (!confirm(`Remove "${item.name}"?`)) return;
    try {
      await MasterService.remove(typeKey, item.id);
      toast.success(item.isSystem ? "Deactivated" : "Removed");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove");
    }
  };

  return (
    <PageContainer title="Masters" description="Lists used across the system: customer categories, brands, quality grades, tray numbers and tax slabs.">
      <div className="flex flex-col lg:flex-row gap-6">
        <aside className="lg:w-60 shrink-0">
          <nav className="flex lg:flex-col gap-1 overflow-x-auto" aria-label="Master lists">
            {MASTER_TYPES.map((t) => (
              <button
                key={t.key}
                type="button"
                id={`master-tab-${t.key}`}
                onClick={() => router.replace(`/settings/masters?type=${t.key}`, { scroll: false })}
                className={cn(
                  "px-4 py-2 rounded-md text-sm font-medium text-left whitespace-nowrap transition-colors",
                  t.key === typeKey ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </aside>

        <Card className="flex-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-primary" />
              {config.label}
            </CardTitle>
            <CardDescription>{config.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="master-new-name">New {config.label.toLowerCase()}</Label>
                <Input
                  id="master-new-name"
                  value={newName}
                  placeholder={`e.g. ${config.defaults ? config.defaults[0].split("|")[0] : "Name"}`}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                />
              </div>
              {config.hasValue && (
                <div className="w-32 space-y-1.5">
                  <Label htmlFor="master-new-value">{config.valueLabel || "Value"}</Label>
                  <Input id="master-new-value" type="number" value={newValue} onChange={(e) => setNewValue(e.target.value)} />
                </div>
              )}
              <Button type="button" id="master-add" onClick={handleAdd} disabled={isAdding || !newName.trim()}>
                {isAdding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                Add
              </Button>
            </div>

            {isLoading ? (
              <div className="text-sm text-muted-foreground py-6 text-center">Loading…</div>
            ) : items.length === 0 ? (
              <div className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-md">No entries yet. Add the first one above.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    {config.hasValue && <TableHead className="w-28">{config.valueLabel || "Value"}</TableHead>}
                    <TableHead>Created</TableHead>
                    <TableHead>Updated</TableHead>
                    <TableHead className="w-28">Active</TableHead>
                    <TableHead className="w-28 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id} data-testid="master-row">
                      <TableCell>
                        {editingId === item.id ? (
                          <Input value={editName} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveEdit()} className="h-8" autoFocus />
                        ) : (
                          <span className={cn("font-medium", item.isActive === false && "line-through text-muted-foreground")}>
                            {item.name}
                            {item.isSystem && <Badge variant="outline" className="ml-2 text-[10px]">default</Badge>}
                          </span>
                        )}
                      </TableCell>
                      {config.hasValue && (
                        <TableCell>
                          {editingId === item.id ? (
                            <Input type="number" value={editValue} onChange={(e) => setEditValue(e.target.value)} className="h-8" />
                          ) : (
                            item.value ?? "—"
                          )}
                        </TableCell>
                      )}
                      <TableCell className="text-xs text-muted-foreground">{stamp(item.createdAt, item.isSystem ? "System" : item.createdByName)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{item.updatedByName ? stamp(item.updatedAt, item.updatedByName) : "—"}</TableCell>
                      <TableCell>
                        <Switch checked={item.isActive !== false} onCheckedChange={() => toggleActive(item)} aria-label={`Toggle ${item.name}`} />
                      </TableCell>
                      <TableCell className="text-right">
                        {editingId === item.id ? (
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" onClick={saveEdit} aria-label="Save">
                              <Check className="h-4 w-4" />
                            </Button>
                            <Button size="icon" variant="ghost" onClick={() => setEditingId(null)} aria-label="Cancel">
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" onClick={() => startEdit(item)} aria-label={`Edit ${item.name}`}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(item)} aria-label={`Remove ${item.name}`}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}

export default function MastersSettingsPage() {
  return (
    <Suspense fallback={<div className="text-sm text-muted-foreground py-8 text-center">Loading…</div>}>
      <MastersSettings />
    </Suspense>
  );
}
