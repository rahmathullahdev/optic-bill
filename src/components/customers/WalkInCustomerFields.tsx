"use client";

/**
 * Customer block typed directly on a transaction form (prescription, sale),
 * modelled on the reference ERP: the operator enters the mobile number
 * first; a known number links the existing customer and fills the rest in,
 * an unknown number plus a name becomes a new customer when the form is
 * saved (the API's find-or-create keeps one customer per mobile number).
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { UserCheck, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useDebounce } from "@/hooks/useDebounce";
import { CustomerService } from "@/services/customer.service";
import { ApiCustomer } from "@/types/customer";
import { toast } from "sonner";

export const GENDERS = ["Male", "Female", "Other"] as const;
export type Gender = (typeof GENDERS)[number];
export const asGender = (v: unknown): Gender | undefined => (GENDERS.includes(v as Gender) ? (v as Gender) : undefined);

/** Last 10 digits of a mobile number: "+91 98765 43210" and "9876543210" compare equal. */
export const phoneKey = (value: unknown) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
};

export const ageFromDob = (dob?: string | null) => {
  if (!dob) return "";
  const [y, m, d] = String(dob).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  // Calendar years, so the age goes up on the birthday itself.
  const now = new Date();
  const years = now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0);
  return years >= 0 ? String(years) : "";
};

export interface WalkInCustomerValue {
  /** Set when the details belong to an existing customer. */
  customerId: string;
  fullName: string;
  phone: string;
  gender?: Gender;
  age: string;
  dob: string;
  email: string;
}

export const EMPTY_WALK_IN: WalkInCustomerValue = { customerId: "", fullName: "", phone: "", gender: undefined, age: "", dob: "", email: "" };

/** True when enough has been typed to create a customer. */
export const hasWalkInDetails = (v: WalkInCustomerValue) => phoneKey(v.phone).length >= 6 && v.fullName.trim().length >= 2;

/** What the API's find-or-create expects (`customer` on prescriptions / checkout). */
export function toInlineCustomerPayload(v: WalkInCustomerValue) {
  return {
    fullName: v.fullName.trim(),
    phone: v.phone.trim(),
    email: v.email.trim() || undefined,
    gender: v.gender,
    dateOfBirth: v.dob ? new Date(v.dob).toISOString() : undefined,
    age: v.age || undefined,
  };
}

const customerDob = (c: ApiCustomer) => (c.dateOfBirth ? String(c.dateOfBirth).split("T")[0] : "");

/** Age for a customer: from the date of birth, or the age recorded at a visit plus the years since. */
export const customerAge = (c: ApiCustomer) => {
  const dob = customerDob(c);
  if (dob) return ageFromDob(dob);
  const rec = c as any;
  if (typeof rec.ageYears !== "number") return "";
  const recorded = new Date(rec.ageRecordedAt || c.createdAt || Date.now());
  const elapsed = Math.max(0, Math.floor((Date.now() - recorded.getTime()) / (365.25 * 24 * 60 * 60 * 1000)));
  return String(rec.ageYears + elapsed);
};

/** Fill the block from a customer record, keeping anything typed that the record lacks. */
function fillFrom(base: WalkInCustomerValue, c: ApiCustomer): WalkInCustomerValue {
  return {
    customerId: String(c.id),
    fullName: c.fullName || base.fullName,
    phone: c.phone || base.phone,
    gender: asGender(c.gender) ?? base.gender,
    dob: customerDob(c) || base.dob,
    age: customerAge(c) || base.age,
    email: c.email || base.email,
  };
}

/** Drop the link and clear the details that came from that customer; keep what was typed by hand. */
function clearFrom(base: WalkInCustomerValue, prev: ApiCustomer | null): WalkInCustomerValue {
  const next = { ...base, customerId: "" };
  if (!prev) return next;
  if (next.fullName === (prev.fullName || "")) next.fullName = "";
  if (next.email === (prev.email || "")) next.email = "";
  if (next.gender === asGender(prev.gender)) next.gender = undefined;
  const prevDob = customerDob(prev);
  if (prevDob && next.dob === prevDob) {
    next.dob = "";
    next.age = "";
  } else if (!prevDob && typeof (prev as any).ageYears === "number" && next.age) {
    next.age = "";
  }
  return next;
}

export interface WalkInCustomerFieldsProps {
  value: WalkInCustomerValue;
  onChange: (next: WalkInCustomerValue, linked: ApiCustomer | null) => void;
  errors?: Partial<Record<"fullName" | "phone" | "email", string | undefined>>;
  /** false = the block may stay empty (walk-in guest sale). */
  required?: boolean;
  disabled?: boolean;
  /** When value.customerId points at a customer not yet linked, copy their details in (false when editing a saved record). */
  fillOnResolve?: boolean;
  /** Prefix for element ids, so two blocks on one page do not clash. */
  idPrefix?: string;
}

export function WalkInCustomerFields({
  value,
  onChange,
  errors = {},
  required = true,
  disabled = false,
  fillOnResolve = true,
  idPrefix = "wc",
}: WalkInCustomerFieldsProps) {
  const [linked, setLinked] = useState<ApiCustomer | null>(null);
  const [lookup, setLookup] = useState<"phone" | "name" | null>(null);
  const [suggestions, setSuggestions] = useState<ApiCustomer[]>([]);
  /** The 10-digit number just typed: a customer with exactly that number is linked by itself. */
  const autoLink = useRef("");

  // Latest props for callbacks that run from effects.
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });

  const link = useCallback((cust: ApiCustomer, fill = true) => {
    const base = latest.current.value;
    const next = fill ? fillFrom(base, cust) : { ...base, customerId: String(cust.id) };
    setLinked(cust);
    setLookup(null);
    latest.current.onChange(next, cust);
  }, []);

  // value.customerId set by the parent (saved record, ?customerId=, draft) → load that one customer.
  useEffect(() => {
    if (!value.customerId) return;
    if (linked && String(linked.id) === value.customerId) return;
    let cancelled = false;
    CustomerService.getCustomerById(value.customerId)
      .then((cust) => { if (!cancelled) link(cust, fillOnResolve); })
      .catch(() => { /* a deleted customer: the typed details stay */ });
    return () => { cancelled = true; };
  }, [value.customerId, linked, link, fillOnResolve]);

  // Matching customers come from the server as the mobile number or name is typed.
  const phoneTerm = useDebounce(lookup === "phone" && !linked ? phoneKey(value.phone) : "", 250);
  const nameTerm = useDebounce(lookup === "name" && !linked ? value.fullName.trim() : "", 250);
  useEffect(() => {
    const by = phoneTerm.length >= 3 ? { phone: phoneTerm } : nameTerm.length >= 2 ? { name: nameTerm } : null;
    let active = true;
    if (!by) {
      void Promise.resolve().then(() => { if (active) setSuggestions([]); });
      return () => { active = false; };
    }
    CustomerService.lookupCustomers(by)
      .then((rows) => {
        if (!active) return;
        const exact = autoLink.current && autoLink.current === phoneTerm ? rows.find((c) => phoneKey(c.phone) === phoneTerm) : undefined;
        autoLink.current = "";
        if (exact && phoneKey(latest.current.value.phone) === phoneTerm) {
          link(exact);
          toast.success(`Existing customer: ${exact.fullName}`);
          return;
        }
        setSuggestions(rows);
      })
      .catch(() => { if (active) setSuggestions([]); });
    return () => { active = false; };
  }, [phoneTerm, nameTerm, link]);

  const unlink = () => {
    const prev = linked;
    setLinked(null);
    onChange(clearFrom(value, prev), null);
  };

  const handlePhoneChange = (phone: string) => {
    let next = { ...value, phone };
    let cust = linked;
    if (cust && phoneKey(phone) !== phoneKey(cust.phone)) {
      next = { ...clearFrom(next, cust), phone };
      cust = null;
      setLinked(null);
    }
    const key = phoneKey(phone);
    // Typing a full number links its customer once the lookup answers; focusing the box does not.
    autoLink.current = !cust && key.length >= 10 ? key : "";
    setLookup("phone");
    onChange(next, cust);
  };

  const set = (patch: Partial<WalkInCustomerValue>) => onChange({ ...value, ...patch }, linked);

  const closeLookupSoon = () => setTimeout(() => setLookup(null), 150);

  const renderSuggestions = (kind: "phone" | "name") =>
    lookup === kind && !linked && suggestions.length > 0 ? (
      <ul className="absolute z-20 mt-1 w-full max-h-56 overflow-auto rounded-md border bg-popover text-popover-foreground shadow-md">
        {suggestions.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { link(c); toast.success(`Existing customer: ${c.fullName}`); }}
            >
              <span className="font-medium truncate">{c.fullName}</span>
              <span className="text-muted-foreground font-mono text-xs shrink-0">{c.phone}</span>
            </button>
          </li>
        ))}
      </ul>
    ) : null;

  const isNew = !linked && hasWalkInDetails(value);
  const star = required ? <span className="text-destructive">*</span> : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-2 relative">
          <Label htmlFor={`${idPrefix}-phone`}>Mobile No {star}</Label>
          <Input
            id={`${idPrefix}-phone`}
            inputMode="tel"
            autoComplete="off"
            placeholder="10-digit mobile number"
            value={value.phone}
            disabled={disabled}
            onChange={(e) => handlePhoneChange(e.target.value)}
            onFocus={() => setLookup("phone")}
            onBlur={closeLookupSoon}
            className={errors.phone ? "border-destructive" : ""}
          />
          {renderSuggestions("phone")}
          {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
        </div>
        <div className="space-y-2 relative">
          <Label htmlFor={`${idPrefix}-name`}>Full Name {star}</Label>
          <Input
            id={`${idPrefix}-name`}
            autoComplete="off"
            placeholder="Customer name"
            value={value.fullName}
            disabled={disabled}
            onChange={(e) => { set({ fullName: e.target.value }); setLookup("name"); }}
            onFocus={() => setLookup("name")}
            onBlur={closeLookupSoon}
            className={errors.fullName ? "border-destructive" : ""}
          />
          {renderSuggestions("name")}
          {errors.fullName && <p className="text-xs text-destructive">{errors.fullName}</p>}
        </div>
        <div className="space-y-2">
          <Label className="invisible md:visible">Status</Label>
          {linked ? (
            <div className="flex items-start justify-between gap-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm dark:border-green-900 dark:bg-green-950/40">
              <div className="flex items-start gap-2 min-w-0">
                <UserCheck className="h-4 w-4 mt-0.5 text-green-600 shrink-0" />
                <div className="min-w-0">
                  <div className="font-medium truncate">Existing customer</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {linked.fullName}{(linked as any).customerCode ? ` · ${(linked as any).customerCode}` : ""}
                  </div>
                </div>
              </div>
              {!disabled && (
                <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs shrink-0" onClick={unlink}>
                  Change
                </Button>
              )}
            </div>
          ) : isNew ? (
            <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm dark:border-blue-900 dark:bg-blue-950/40">
              <UserPlus className="h-4 w-4 mt-0.5 text-blue-600 shrink-0" />
              <div>
                <div className="font-medium">New customer</div>
                <div className="text-xs text-muted-foreground">Saved to Customers when you save.</div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground pt-2">
              {required
                  ? "Type the mobile number first. Known customers fill in automatically."
                  : "Leave blank for a walk-in guest, or type the mobile number: known customers fill in automatically."}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-2">
          <Label>Gender</Label>
          <RadioGroup
            value={value.gender ?? ""}
            className="flex gap-4 mt-2"
            disabled={disabled}
            onValueChange={(v: any) => set({ gender: asGender(v) })}
          >
            {GENDERS.map((g) => (
              <div key={g} className="flex items-center space-x-2">
                <RadioGroupItem value={g} id={`${idPrefix}-gender-${g}`} />
                <Label htmlFor={`${idPrefix}-gender-${g}`}>{g}</Label>
              </div>
            ))}
          </RadioGroup>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-age`}>Age</Label>
            <Input
              id={`${idPrefix}-age`}
              type="number"
              min={0}
              max={120}
              placeholder="Years"
              value={value.age}
              disabled={disabled}
              onChange={(e) => set({ age: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-dob`}>Date of Birth</Label>
            <Input
              id={`${idPrefix}-dob`}
              type="date"
              value={value.dob}
              disabled={disabled}
              onChange={(e) => {
                const age = ageFromDob(e.target.value);
                set({ dob: e.target.value, ...(age ? { age } : {}) });
              }}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-email`}>Email</Label>
          <Input
            id={`${idPrefix}-email`}
            type="email"
            placeholder="Optional"
            value={value.email}
            disabled={disabled}
            onChange={(e) => set({ email: e.target.value })}
            className={errors.email ? "border-destructive" : ""}
          />
          {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
        </div>
      </div>
    </div>
  );
}
