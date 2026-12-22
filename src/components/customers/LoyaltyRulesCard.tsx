"use client";

import { useEffect, useState } from "react";
import { Edit2, Gift, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useFetch } from "@/hooks/useApi";
import { ApiError, fetchClient } from "@/lib/api-client";
import { formatCurrency } from "@/lib/utils";
import { SettingsService } from "@/services/settings.service";
import { DEFAULT_LOYALTY_RULES, describeEarning, describeUse, loyaltyRulesSchema, pointsFor, rateOf, type LoyaltyBalances, type LoyaltyRules } from "@/lib/offers/loyalty";

interface LoyaltyState { rules: LoyaltyRules; balances: LoyaltyBalances | null; customers: number; points: number; divided: number }

/** The rules as typed: amounts in rupees, and a field can be empty while it is being changed. */
type Form = Pick<LoyaltyRules, "earnOn" | "redeemOn" | "takeBackOnReturn"> & Record<"earnPoints" | "earnPer" | "pointValue" | "minPoints" | "maxPercent", string>;
const toForm = (r: LoyaltyRules): Form => ({ ...r, earnPoints: String(r.earnPoints), earnPer: String(r.earnPer / 100), pointValue: String(r.pointValue / 100), minPoints: String(r.minPoints), maxPercent: String(r.maxPercent) });
const fromForm = (f: Form) => loyaltyRulesSchema.safeParse({
  ...f, earnPoints: Number(f.earnPoints), earnPer: Math.round(Number(f.earnPer) * 100), pointValue: Math.round(Number(f.pointValue) * 100), minPoints: Number(f.minPoints), maxPercent: Number(f.maxPercent),
});
const messageOf = (e: unknown) => (e instanceof ApiError && (e.data as { message?: string })?.message) || (e instanceof Error ? e.message : "Could not save");
const count = (n: number) => n.toLocaleString("en-IN");

/** How customers earn and use loyalty points, and what happens to points given before these rules. */
export function LoyaltyRulesCard() {
  const [by, setBy] = useState("100");
  const validBy = Number.isInteger(Number(by)) && Number(by) >= 2 && Number(by) <= 1000;
  const { data, refetch } = useFetch<{ data: LoyaltyState }>(`/offers/loyalty?by=${validBy ? Number(by) : 100}`, { instant: true });
  const [state, setState] = useState<LoyaltyState | null>(null);
  const [form, setForm] = useState<Form>(toForm(DEFAULT_LOYALTY_RULES));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"KEPT" | "DIVIDED" | null>(null);

  useEffect(() => {
    const next = data?.data;
    if (next) Promise.resolve().then(() => setState(next));
  }, [data]);
  const rules = state?.rules;
  useEffect(() => {
    if (rules && !open) Promise.resolve().then(() => setForm(toForm(rules)));
  }, [rules, open]);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const parsed = fromForm(form);
  const decided = !!state?.balances;

  const save = async () => {
    if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    setBusy(true);
    try {
      await SettingsService.updateSettings({ loyalty: parsed.data });
      toast.success("Loyalty rules saved");
      setOpen(false);
      await refetch();
    } catch (e) {
      toast.error(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const decide = async () => {
    setBusy(true);
    try {
      await fetchClient("/offers/loyalty", { method: "POST", data: asking === "DIVIDED" ? { choice: "DIVIDED", by: Number(by) } : { choice: "KEPT" } });
      toast.success(asking === "DIVIDED" ? "Points divided" : "Points kept as they are");
      await refetch();
    } catch (e) {
      toast.error(messageOf(e));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  if (!state || !rules) return null;
  const field = (key: "earnPoints" | "earnPer" | "pointValue" | "minPoints" | "maxPercent", label: string, hint?: string, step = "1") => (
    <div className="space-y-2">
      <Label htmlFor={`loyalty-${key}`}>{label}</Label>
      <Input id={`loyalty-${key}`} type="number" min={0} step={step} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} disabled={busy} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  const toggle = (key: "earnOn" | "redeemOn" | "takeBackOnReturn", label: string, hint: string, disabled = false) => (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch checked={form[key]} onCheckedChange={(v) => set({ [key]: v })} disabled={busy || disabled} aria-label={label} data-testid={`loyalty-${key}`} />
    </div>
  );
  const example = parsed.success ? pointsFor(rateOf(parsed.data), 100_000) : 0;

  return (
    <Card data-testid="loyalty-card">
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-primary/10 rounded-lg shrink-0 mt-0.5"><Gift className="h-4 w-4 text-primary" /></div>
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                Loyalty points
                <Badge variant="secondary" className="text-[10px] uppercase font-bold">{rules.redeemOn ? "Earn and use" : rules.earnOn ? "Earn only" : "Off"}</Badge>
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1" data-testid="loyalty-summary">
                {describeEarning(rules)}. {rules.redeemOn ? `${describeUse(rules)}.` : "Customers cannot use points yet."} {count(state.customers)} customers hold {count(state.points)} points.
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="shrink-0" onClick={() => setOpen((o) => !o)} data-testid="loyalty-setup">
            <Edit2 className="h-3.5 w-3.5 mr-2" />{open ? "Hide" : "Set up"}
          </Button>
        </div>
      </CardHeader>
      {open && (
        <CardContent className="pt-0 space-y-6">
          {!decided ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/20 p-4 space-y-3" data-testid="loyalty-balances">
              <div>
                <p className="text-sm font-medium">First decide about the points customers already have</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Until now every ₹1 spent gave 1 point. Customers can use points only after you choose. This can be done once.
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="loyalty-by" className="text-xs">Divide by</Label>
                  <Input id="loyalty-by" type="number" min={2} max={1000} className="w-24 bg-background" value={by} onChange={(e) => setBy(e.target.value)} disabled={busy} />
                </div>
                <Button onClick={() => setAsking("DIVIDED")} disabled={busy || !validBy} data-testid="loyalty-divide">Divide the points</Button>
                <Button variant="outline" onClick={() => setAsking("KEPT")} disabled={busy} data-testid="loyalty-keep">Keep them as they are</Button>
              </div>
              <p className="text-xs text-muted-foreground" data-testid="loyalty-effect">
                {validBy ? `${count(state.points)} points become ${count(state.divided)}. Points earned under the rules below are not divided.` : "Divide by a whole number from 2 to 1000."}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="loyalty-decided">
              Earlier points were {state.balances!.choice === "DIVIDED" ? `divided by ${state.balances!.by}: ${count(state.balances!.before)} became ${count(state.balances!.after)}` : "kept as they were"} on {new Date(state.balances!.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{state.balances!.byName ? ` by ${state.balances!.byName}` : ""}.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-4">
              {toggle("earnOn", "Give points on sales", "Added to the customer when a bill is made.")}
              <div className="grid grid-cols-2 gap-4">
                {field("earnPoints", "Points given")}
                {field("earnPer", "For every (₹) spent", undefined, "0.01")}
              </div>
              {toggle("takeBackOnReturn", "Take points back on returns", "Points earned on returned goods are removed. Points the customer used on them always come back.")}
            </div>
            <div className="space-y-4">
              {toggle("redeemOn", "Let customers use points", decided ? "Shown on New Invoice once a customer is chosen." : "Available after you decide about the earlier points.", !decided)}
              <div className="grid grid-cols-2 gap-4">
                {field("pointValue", "1 point is worth (₹)", undefined, "0.01")}
                {field("maxPercent", "Most of a bill (%)", "100 = the whole bill")}
                {field("minPoints", "Fewest points at a time", "0 = no limit")}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={`text-sm ${parsed.success ? "text-muted-foreground" : "text-destructive"}`} data-testid="loyalty-example">
              {parsed.success ? `A ${formatCurrency(100_000)} bill gives ${count(example)} points, worth ${formatCurrency(example * parsed.data.pointValue)} off later.` : parsed.error.issues[0].message}
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
              <Button onClick={save} disabled={busy || !parsed.success} data-testid="loyalty-save"><Save className="h-4 w-4 mr-2" />{busy ? "Saving..." : "Save loyalty rules"}</Button>
            </div>
          </div>
        </CardContent>
      )}

      <AlertDialog open={!!asking} onOpenChange={(o) => { if (!o && !busy) setAsking(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking === "DIVIDED" ? `Divide earlier points by ${by}?` : "Keep all points as they are?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "DIVIDED"
                ? `${count(state.customers)} customers hold ${count(state.points)} points. They will hold ${count(state.divided)} after this. You cannot undo it here.`
                : `${count(state.customers)} customers keep ${count(state.points)} points, worth ${formatCurrency(state.points * rules.pointValue)} off future bills. You cannot change this here later.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => decide()} disabled={busy} data-testid="loyalty-confirm">{asking === "DIVIDED" ? "Divide the points" : "Keep them"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
