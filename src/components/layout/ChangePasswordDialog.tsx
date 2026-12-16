"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchClient } from "@/lib/api-client";

const EMPTY = { currentPassword: "", newPassword: "", repeat: "" };

export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const close = (next: boolean) => { if (!next) setForm(EMPTY); onOpenChange(next); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.newPassword !== form.repeat) return toast.error("The two new passwords do not match");
    setBusy(true);
    try {
      await fetchClient("/auth/password", { method: "POST", data: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      toast.success("Password changed");
      close(false);
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not change the password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
            <DialogDescription>You stay signed in on this device.</DialogDescription>
          </DialogHeader>
          {([["currentPassword", "Current password", "current-password"], ["newPassword", "New password", "new-password"], ["repeat", "New password again", "new-password"]] as const).map(([key, label, auto]) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={`pw-${key}`}>{label}</Label>
              <Input id={`pw-${key}`} type="password" autoComplete={auto} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </div>
          ))}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Change password"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
