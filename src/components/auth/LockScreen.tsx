"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth-context";

export const AUTO_LOCK_KEY = "autoLockMinutes";

/** Locks the screen after the minutes of quiet chosen on this device. */
function useAutoLock(active: boolean, lock: () => Promise<void>) {
  const lockRef = useRef(lock);
  useEffect(() => { lockRef.current = lock; });
  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, touch, { passive: true, capture: true });
    const timer = setInterval(() => {
      const minutes = Number(localStorage.getItem(AUTO_LOCK_KEY)) || 0;
      // Try again a minute later when the server could not be reached.
      if (minutes && Date.now() - last > minutes * 60_000) { last = Date.now() - (minutes - 1) * 60_000; lockRef.current().catch(() => {}); }
    }, 5000);
    return () => { clearInterval(timer); for (const e of events) window.removeEventListener(e, touch, { capture: true }); };
  }, [active]);
}

/**
 * Covers the app while it is locked. The page stays as it was, so a bill
 * being typed is still there after unlocking. A native modal dialog, because
 * it also blocks any other dialog that was open. Browsers let a second Esc
 * close a dialog whatever the page says, so it opens again if that happens.
 */
export function LockScreen({ children }: { children: ReactNode }) {
  const { user, locked, openedLocked, lock, unlock, logout } = useAuth();
  const ref = useRef<HTMLDialogElement>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [onlyPassword, setOnlyPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  useAutoLock(!!user && !locked, lock);

  useEffect(() => {
    const dialog = ref.current;
    if (locked && dialog && !dialog.open) dialog.showModal();
    if (!locked && dialog?.open) dialog.close();
  }, [locked]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await unlock(pin);
      setOnlyPassword(false);
    } catch (err: any) {
      setError(err?.data?.message || err?.message || "Could not unlock");
      if (err?.data?.code === "PASSWORD") setOnlyPassword(true);
    } finally {
      setPin("");
      setBusy(false);
    }
  };

  return (
    <>
      {!(locked && openedLocked) && <div className={locked ? "invisible" : "contents"}>{children}</div>}
      <dialog ref={ref} onCancel={(e) => e.preventDefault()} onClose={() => { if (locked) ref.current?.showModal(); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") e.preventDefault(); }} className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none bg-background text-foreground" aria-label="Screen locked" data-testid="lock-screen">
        {locked && (
          <div className="flex h-full items-center justify-center p-4">
            <form onSubmit={submit} className="w-full max-w-xs space-y-4 text-center">
              <Lock className="mx-auto h-10 w-10 text-primary" />
              <div><h1 className="text-lg font-semibold">Screen locked</h1><p className="text-sm text-muted-foreground">{user?.name || user?.email}</p></div>
              {!onlyPassword && (
                <>
                  <Input id="unlock-pin" type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={6} placeholder="PIN" aria-label="PIN" className="text-center text-lg tracking-[0.5em]" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
                  <Button id="unlock" type="submit" className="w-full" disabled={busy || pin.length < 4}>{busy ? "Checking…" : "Unlock"}</Button>
                </>
              )}
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              <Button type="button" variant="ghost" className="w-full" onClick={logout}>Sign in with password</Button>
            </form>
          </div>
        )}
      </dialog>
    </>
  );
}
