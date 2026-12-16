"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AUTO_LOCK_KEY } from "@/components/auth/LockScreen";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFetch } from "@/hooks/useApi";
import { fetchClient } from "@/lib/api-client";

const MINUTES: Record<string, string> = { "0": "Never", "5": "After 5 minutes", "10": "After 10 minutes", "15": "After 15 minutes", "30": "After 30 minutes" };

/** The user's own PIN for unlocking a locked screen, and when this device locks by itself. */
export function PinDialog({ onClose }: { onClose: () => void }) {
  const { data } = useFetch<{ data: { hasPin: boolean } }>("/auth/pin");
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [minutes, setMinutes] = useState(() => localStorage.getItem(AUTO_LOCK_KEY) || "0");
  const [busy, setBusy] = useState(false);
  const hasPin = data?.data.hasPin;

  const save = async (next: string | null) => {
    setBusy(true);
    try {
      await fetchClient("/auth/pin", { method: "POST", data: { password, pin: next } });
      if (next === null) localStorage.removeItem(AUTO_LOCK_KEY);
      toast.success(next === null ? "PIN removed" : "PIN saved");
      onClose();
    } catch (err: any) {
      toast.error(err?.data?.message || err?.message || "Could not save the PIN");
    } finally {
      setBusy(false);
    }
  };
  const chooseMinutes = (v: string) => { setMinutes(v); localStorage.setItem(AUTO_LOCK_KEY, v); toast.success(v === "0" ? "This device will not lock by itself" : `This device locks ${MINUTES[v].toLowerCase()} of no use`); };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={(e) => { e.preventDefault(); save(pin); }} className="space-y-4">
          <DialogHeader><DialogTitle>Screen lock PIN</DialogTitle><DialogDescription>Lock the screen when you step away, and open it again with 4 to 6 digits instead of your password.</DialogDescription></DialogHeader>
          {hasPin && (
            <div className="space-y-1.5">
              <Label>Lock this device by itself</Label>
              <Select value={minutes} onValueChange={(v) => v && chooseMinutes(v)}>
                <SelectTrigger id="auto-lock" className="w-full"><SelectValue>{MINUTES[minutes] || "Never"}</SelectValue></SelectTrigger>
                <SelectContent>{Object.entries(MINUTES).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5"><Label htmlFor="pin-new">{hasPin ? "New PIN" : "PIN"}</Label><Input id="pin-new" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} /></div>
          <div className="space-y-1.5"><Label htmlFor="pin-password">Your password</Label><Input id="pin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <DialogFooter>
            {hasPin && <Button type="button" variant="ghost" className="text-destructive sm:mr-auto" disabled={busy || !password} onClick={() => save(null)}>Remove PIN</Button>}
            <Button id="pin-save" type="submit" disabled={busy || pin.length < 4 || !password}>{busy ? "Saving…" : "Save PIN"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
