"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchClient } from "@/lib/api-client";
import { LEDGER_TYPES, OWN_LEDGER_TYPES, type Ledger, type LedgerType } from "@/lib/accounts/groups";

/** Adds or edits a ledger of the shop's own. Remount with a `key` per ledger. */
export function LedgerDialog({ ledger, groups, onClose, onSaved }: { ledger: Ledger | null; groups: Ledger[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(ledger?.name || "");
  const [type, setType] = useState<LedgerType>(ledger?.type || "BANK");
  const [isGroup, setIsGroup] = useState(ledger?.isGroup || false);
  const [parentId, setParentId] = useState(ledger?.parentId || "none");
  const [printCode, setPrintCode] = useState(ledger?.printCode || "");
  const [notes, setNotes] = useState(ledger?.notes || "");
  const [saving, setSaving] = useState(false);
  const parents = groups.filter((g) => g.type === type && g.id !== ledger?.id);
  const parent = isGroup ? undefined : parents.find((g) => g.id === parentId);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await fetchClient(ledger ? `/accounts/ledgers/${ledger.id}` : "/accounts/ledgers", { method: ledger ? "PUT" : "POST", data: { name, type, isGroup, parentId: parent?.id || null, printCode, notes } });
      toast.success(ledger ? `${name} updated` : `${name} added`);
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not save the ledger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{ledger ? `Edit ${ledger.name}` : "New ledger"}</DialogTitle>
            <DialogDescription>For example a bank account, the owner&apos;s capital, a loan or the shop&apos;s furniture. Customers, suppliers and expenses already have their own.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2"><Label htmlFor="ledger-name">Name</Label><Input id="ledger-name" required value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => v && setType(v as LedgerType)}>
                <SelectTrigger id="ledger-type" className="w-full"><SelectValue>{LEDGER_TYPES[type].label}</SelectValue></SelectTrigger>
                <SelectContent>{OWN_LEDGER_TYPES.map((t) => <SelectItem key={t} value={t}>{LEDGER_TYPES[t].label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Group</Label>
              <Select value={parent?.id || "none"} onValueChange={(v) => setParentId(v || "none")} disabled={isGroup || !parents.length}>
                <SelectTrigger id="ledger-group" className="w-full"><SelectValue>{parent?.name || "None"}</SelectValue></SelectTrigger>
                <SelectContent><SelectItem value="none">None</SelectItem>{parents.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <label className="col-span-2 flex items-center gap-2 text-sm cursor-pointer"><Checkbox checked={isGroup} onCheckedChange={(v) => setIsGroup(!!v)} />This is a group: a heading other ledgers sit under</label>
            <div className="space-y-1.5"><Label htmlFor="ledger-code">Print code</Label><Input id="ledger-code" value={printCode} onChange={(e) => setPrintCode(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="ledger-notes">Notes</Label><Input id="ledger-notes" placeholder="Account number, branch…" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button id="ledger-save" type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
