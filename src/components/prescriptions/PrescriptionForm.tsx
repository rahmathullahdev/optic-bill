"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { CheckCircle, UserCheck, UserPlus } from "lucide-react";
import { Prescription } from "@/types/prescription";
import { CustomerService } from "@/services/customer.service";
import { PrescriptionService } from "@/services/prescription.service";
import { ApiCustomer } from "@/types/customer";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFetch } from "@/hooks/useApi";

/** Last 10 digits of a mobile number: "+91 98765 43210" and "9876543210" compare equal. */
const phoneKey = (value: unknown) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
};

const ageFromDob = (dob?: string | null) => {
  if (!dob) return "";
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return "";
  const years = Math.floor((Date.now() - birth.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
  return years >= 0 ? String(years) : "";
};

const GENDERS = ["Male", "Female", "Other"] as const;
type Gender = (typeof GENDERS)[number];
const asGender = (v: unknown): Gender | undefined => (GENDERS.includes(v as Gender) ? (v as Gender) : undefined);

const eyeMeasurementSchema = z.object({
  sph: z.string().optional().nullable(),
  cyl: z.string().optional().nullable(),
  axis: z.coerce.number().optional().nullable(),
  va: z.string().optional().nullable(),
});

const prescriptionTestSchema = z.object({
  testType: z.enum(["OLD_LENS", "AR_READING", "MANUAL_TESTING", "SPECTACLE"]),
  rightEyeDv: eyeMeasurementSchema.optional(),
  rightEyeNv: eyeMeasurementSchema.optional(),
  rightEyeAdd: z.string().optional().nullable(),
  rightEyePd: z.string().optional().nullable(),
  rightEyePrism: z.string().optional().nullable(),
  rightEyeBc: z.string().optional().nullable(),
  rightEyeDia: z.string().optional().nullable(),
  leftEyeDv: eyeMeasurementSchema.optional(),
  leftEyeNv: eyeMeasurementSchema.optional(),
  leftEyeAdd: z.string().optional().nullable(),
  leftEyePd: z.string().optional().nullable(),
  leftEyePrism: z.string().optional().nullable(),
  leftEyeBc: z.string().optional().nullable(),
  leftEyeDia: z.string().optional().nullable(),
});

const prescriptionSchema = z
  .object({
    // Customer block: typed directly on the form (like the reference ERP).
    // customerId is set when the mobile number matches an existing customer;
    // otherwise the server creates the customer when the prescription is saved.
    customerId: z.string().optional(),
    customerName: z.string().min(2, "Customer name is required"),
    customerPhone: z.string().refine((v) => phoneKey(v).length >= 6, "Enter a valid mobile number"),
    customerGender: z.enum(GENDERS).optional(),
    customerDob: z.string().optional(),
    customerAge: z.string().optional(),
    customerEmail: z.string().email("Invalid email").optional().or(z.literal("")),

    // The prescription is usually for the customer; a family member can be named instead.
    forSomeoneElse: z.boolean(),
    patientName: z.string().optional(),
    patientAge: z.string().optional(),
    patientGender: z.enum(GENDERS).optional(),

    prescriptionType: z.enum(["EYEWEAR", "CONTACT_LENS"]),
    cardDescription: z.string().optional().nullable(),
    countInRecords: z.boolean(),

    lensTypes: z.array(z.string()),
    lensRecommendations: z.array(z.string()).optional(),
    notes: z.string().optional().nullable(),

    tests: z.array(prescriptionTestSchema),

    branchName: z.string().optional(),
    referralCode: z.string().optional(),
    doctorName: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.forSomeoneElse && !(v.patientName || "").trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["patientName"], message: "Patient name is required" });
    }
  });

type PrescriptionValues = z.infer<typeof prescriptionSchema>;

interface PrescriptionFormProps {
  initialData?: Prescription;
}

const LENS_TYPES = ["Constant Use", "Reading Wear", "Distance Wear", "Single Vision", "Progressive", "Bifocal"];
const LENS_RECOMMENDATIONS = ["Hard Coating", "Anti-Reflection", "Blue Cut", "Photochromic", "Transition", "Polycarbonate"];
const TEST_TYPES = [
  { id: "OLD_LENS", label: "OLD LENS POWER" },
  { id: "AR_READING", label: "AR READING" },
  { id: "MANUAL_TESTING", label: "MANUAL TESTING" },
  { id: "SPECTACLE", label: "SPECTACLE PRESCRIPTION" },
] as const;

export function PrescriptionForm({ initialData }: PrescriptionFormProps) {
  const router = useRouter();
  const [customers, setCustomers] = useState<ApiCustomer[]>([]);
  const [customersLoaded, setCustomersLoaded] = useState(false);
  const [linked, setLinked] = useState<ApiCustomer | null>(null);
  const [lookup, setLookup] = useState<"phone" | "name" | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTestTab, setActiveTestTab] = useState<string>("SPECTACLE");
  const [prescriptionDateTime, setPrescriptionDateTime] = useState(() =>
    new Date().toISOString().slice(0, 16)
  );

  // Doctors = active optometrist users + every doctor name already used on a prescription
  const { data: doctorsRes, isLoading: doctorsLoading } = useFetch<{ success: boolean; data: { id: string; name: string; source: "staff" | "history" }[] }>("/doctors");
  const doctors = doctorsRes?.data || [];

  const initial = initialData as any;
  const form = useForm<PrescriptionValues>({
    resolver: zodResolver(prescriptionSchema),
    defaultValues: {
      customerId: initialData?.customerId ? String(initialData.customerId) : "",
      customerName: initial?.isForFamilyMember ? "" : initial?.patientName || "",
      customerPhone: initial?.patientMobile || "",
      customerEmail: initial?.patientEmail || "",
      customerDob: initial?.patientDob ? String(initial.patientDob).split("T")[0] : "",
      customerAge: initial?.isForFamilyMember ? "" : initial?.patientAge || ageFromDob(initial?.patientDob),
      customerGender: initial?.isForFamilyMember ? undefined : asGender(initial?.patientGender),
      forSomeoneElse: Boolean(initial?.isForFamilyMember),
      patientName: initial?.isForFamilyMember ? initial?.patientName || "" : "",
      patientAge: initial?.isForFamilyMember ? initial?.patientAge || "" : "",
      patientGender: initial?.isForFamilyMember ? asGender(initial?.patientGender) : undefined,
      doctorName: initial?.doctorName || "",
      referralCode: initial?.referralCode || "",
      cardDescription: initial?.cardDescription || "",
      notes: initial?.notes || "",
      prescriptionType: initialData?.prescriptionType || "EYEWEAR",
      countInRecords: initialData?.countInRecords ?? true,
      lensTypes: initialData?.lensTypes || [],
      lensRecommendations: initial?.lensRecommendations || [],
      tests: initialData?.tests?.length ? initialData.tests : [
        { testType: "SPECTACLE" },
        { testType: "OLD_LENS" },
        { testType: "AR_READING" },
        { testType: "MANUAL_TESTING" }
      ],
    },
  });

  /** Use an existing customer; `fill` copies their details into the form. */
  const linkCustomer = useCallback((cust: ApiCustomer, fill = true) => {
    form.setValue("customerId", String(cust.id));
    if (fill) {
      form.setValue("customerName", cust.fullName || "", { shouldValidate: true });
      form.setValue("customerPhone", cust.phone || "", { shouldValidate: true });
      const gender = asGender(cust.gender);
      if (gender) form.setValue("customerGender", gender);
      if (cust.dateOfBirth) {
        const dob = String(cust.dateOfBirth).split("T")[0];
        form.setValue("customerDob", dob);
        form.setValue("customerAge", ageFromDob(dob));
      } else if (typeof (cust as any).ageYears === "number") {
        // Age recorded at a visit without a date of birth: add the years since.
        const recorded = new Date((cust as any).ageRecordedAt || cust.createdAt || Date.now());
        const elapsed = Math.max(0, Math.floor((Date.now() - recorded.getTime()) / (365.25 * 24 * 60 * 60 * 1000)));
        form.setValue("customerAge", String((cust as any).ageYears + elapsed));
      }
      if (cust.email) form.setValue("customerEmail", cust.email);
    }
    setLinked(cust);
    setLookup(null);
  }, [form]);

  /**
   * Drop the link to an existing customer. Details that were filled in from
   * that customer are cleared too, so they are not saved onto whoever is
   * typed next; anything the operator changed by hand is kept.
   */
  const unlinkCustomer = useCallback(() => {
    const prev = linked;
    form.setValue("customerId", "");
    if (prev) {
      if (form.getValues("customerName") === (prev.fullName || "")) form.setValue("customerName", "");
      if (form.getValues("customerEmail") === (prev.email || "")) form.setValue("customerEmail", "");
      if (form.getValues("customerGender") === asGender(prev.gender)) form.setValue("customerGender", undefined);
      const prevDob = prev.dateOfBirth ? String(prev.dateOfBirth).split("T")[0] : "";
      if (prevDob && form.getValues("customerDob") === prevDob) {
        form.setValue("customerDob", "");
        form.setValue("customerAge", "");
      } else if (!prevDob && typeof (prev as any).ageYears === "number" && form.getValues("customerAge")) {
        form.setValue("customerAge", "");
      }
    }
    setLinked(null);
  }, [form, linked]);

  useEffect(() => {
    async function loadCustomers() {
      try {
        const data = await CustomerService.getCustomers();
        setCustomers(data);
        const queryCustomerId = new URLSearchParams(window.location.search).get("customerId");
        const targetId = queryCustomerId || (initialData?.customerId ? String(initialData.customerId) : "");
        if (targetId) {
          const matched = data.find((c) => String(c.id) === String(targetId));
          // When editing, keep what was saved on the prescription; only fill for a fresh form.
          if (matched) linkCustomer(matched, !initialData);
        }
      } catch {
        toast.error("Failed to load customers");
      } finally {
        setCustomersLoaded(true);
      }
    }
    loadCustomers();
  }, [linkCustomer, initialData]);

  const customerPhone = form.watch("customerPhone");
  const customerName = form.watch("customerName");
  const forSomeoneElse = form.watch("forSomeoneElse");

  const handlePhoneChange = (value: string) => {
    form.setValue("customerPhone", value, { shouldValidate: form.formState.isSubmitted });
    if (linked && phoneKey(value) !== phoneKey(linked.phone)) unlinkCustomer();
    const key = phoneKey(value);
    if (!linked && key.length >= 10) {
      const exact = customers.find((c) => phoneKey(c.phone) === key);
      if (exact) {
        linkCustomer(exact);
        toast.success(`Existing customer: ${exact.fullName}`);
        return;
      }
    }
    setLookup("phone");
  };

  const handleNameChange = (value: string) => {
    form.setValue("customerName", value, { shouldValidate: form.formState.isSubmitted });
    setLookup("name");
  };

  // Matches shown under the field being typed in, like the reference ERP's lookup.
  const suggestions = useMemo(() => {
    if (!lookup || linked) return [];
    if (lookup === "phone") {
      const q = phoneKey(customerPhone);
      if (q.length < 3) return [];
      return customers.filter((c) => phoneKey(c.phone).includes(q)).slice(0, 6);
    }
    const q = (customerName || "").trim().toLowerCase();
    if (q.length < 2) return [];
    return customers.filter((c) => (c.fullName || "").toLowerCase().includes(q)).slice(0, 6);
  }, [lookup, linked, customerPhone, customerName, customers]);

  const closeLookupSoon = () => setTimeout(() => setLookup(null), 150);

  const renderSuggestions = (kind: "phone" | "name") =>
    lookup === kind && suggestions.length > 0 ? (
      <ul className="absolute z-20 mt-1 w-full max-h-56 overflow-auto rounded-md border bg-popover text-popover-foreground shadow-md">
        {suggestions.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-accent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { linkCustomer(c); toast.success(`Existing customer: ${c.fullName}`); }}
            >
              <span className="font-medium truncate">{c.fullName}</span>
              <span className="text-muted-foreground font-mono text-xs shrink-0">{c.phone}</span>
            </button>
          </li>
        ))}
      </ul>
    ) : null;

  const isNewCustomer = !linked && phoneKey(customerPhone).length >= 6 && (customerName || "").trim().length >= 2;

  const { fields: testFields } = useFieldArray({
    control: form.control,
    name: "tests",
  });

  const prescriptionType = form.watch("prescriptionType");

  // Auto-calculation logic for Near Vision (NV) based on Distance Vision (DV) + ADD
  const calculateNV = (testIndex: number, eye: "rightEye" | "leftEye") => {
    const dvSph = form.getValues(`tests.${testIndex}.${eye}Dv.sph`);
    const add = form.getValues(`tests.${testIndex}.${eye}Add`);

    if (dvSph && add) {
      const dvVal = parseFloat(dvSph);
      const addVal = parseFloat(add);
      if (!isNaN(dvVal) && !isNaN(addVal)) {
        const nvVal = dvVal + addVal;
        // Format to +2.50 or -1.25
        const formattedNv = (nvVal > 0 ? "+" : "") + nvVal.toFixed(2);
        form.setValue(`tests.${testIndex}.${eye}Nv.sph`, formattedNv, { shouldValidate: true });
      }
    }

    // Auto-copy CYL and AXIS from DV to NV
    const dvCyl = form.getValues(`tests.${testIndex}.${eye}Dv.cyl`);
    const dvAxis = form.getValues(`tests.${testIndex}.${eye}Dv.axis`);
    if (dvCyl) form.setValue(`tests.${testIndex}.${eye}Nv.cyl`, dvCyl);
    if (dvAxis !== undefined && dvAxis !== null) form.setValue(`tests.${testIndex}.${eye}Nv.axis`, dvAxis);
  };

  const onSubmit = async (values: PrescriptionValues) => {
    setIsSubmitting(true);
    try {
      // Filter out empty tests to only send ones with actual data
      const activeTests = values.tests?.filter(t =>
        t.rightEyeDv?.sph || t.leftEyeDv?.sph || t.rightEyeNv?.sph || t.leftEyeNv?.sph
      ) || [];

      const customer = {
        fullName: values.customerName.trim(),
        phone: values.customerPhone.trim(),
        email: values.customerEmail?.trim() || undefined,
        gender: values.customerGender,
        dateOfBirth: values.customerDob ? new Date(values.customerDob).toISOString() : undefined,
        age: values.customerAge || undefined,
      };
      const forOther = values.forSomeoneElse;

      const payload: Record<string, any> = {
        // Existing customer → id. New customer → details; the server reuses
        // the record that owns this mobile number or creates one.
        customerId: values.customerId || undefined,
        customer: values.customerId ? undefined : customer,
        patientName: forOther ? (values.patientName || "").trim() : customer.fullName,
        patientMobile: customer.phone,
        patientEmail: values.customerEmail || "",
        patientDob: forOther ? undefined : values.customerDob || undefined,
        patientAge: forOther ? values.patientAge || undefined : values.customerAge || undefined,
        patientGender: forOther ? values.patientGender : values.customerGender,
        isForFamilyMember: forOther,
        doctorName: values.doctorName,
        referralCode: values.referralCode,
        prescriptionType: values.prescriptionType,
        cardDescription: values.cardDescription,
        countInRecords: values.countInRecords,
        lensTypes: values.lensTypes,
        lensRecommendations: values.lensRecommendations,
        notes: values.notes,
        tests: activeTests,
        prescriptionDate: prescriptionDateTime ? new Date(prescriptionDateTime).toISOString() : undefined,
      };

      if (initialData) {
        await PrescriptionService.updatePrescription(initialData.id, payload);
        toast.success("Prescription updated successfully");
      } else {
        await PrescriptionService.createPrescription(payload);
        toast.success(
          values.customerId
            ? "Prescription saved"
            : `Prescription saved. ${customer.fullName} was added to Customers.`
        );
      }
      router.push("/prescriptions");
      router.refresh();
    } catch (error: any) {
      toast.error(error?.message || "Failed to save prescription");
    } finally {
      setIsSubmitting(false);
    }
  };

  const errors = form.formState.errors;

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 w-full pb-20">
      {/* Customer block: type the mobile number first; a known number fills the rest in. */}
      <Card>
        <CardHeader className="py-3 border-b bg-muted/10">
          <CardTitle className="text-lg">Customer</CardTitle>
        </CardHeader>
        <CardContent className="pt-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2 relative">
              <Label htmlFor="customerPhone">Mobile No <span className="text-destructive">*</span></Label>
              <Input
                id="customerPhone"
                inputMode="tel"
                autoComplete="off"
                placeholder="10-digit mobile number"
                value={customerPhone || ""}
                onChange={(e) => handlePhoneChange(e.target.value)}
                onFocus={() => setLookup("phone")}
                onBlur={closeLookupSoon}
                className={errors.customerPhone ? "border-destructive" : ""}
              />
              {renderSuggestions("phone")}
              {errors.customerPhone && <p className="text-xs text-destructive">{errors.customerPhone.message}</p>}
            </div>
            <div className="space-y-2 relative">
              <Label htmlFor="customerName">Full Name <span className="text-destructive">*</span></Label>
              <Input
                id="customerName"
                autoComplete="off"
                placeholder="Customer name"
                value={customerName || ""}
                onChange={(e) => handleNameChange(e.target.value)}
                onFocus={() => setLookup("name")}
                onBlur={closeLookupSoon}
                className={errors.customerName ? "border-destructive" : ""}
              />
              {renderSuggestions("name")}
              {errors.customerName && <p className="text-xs text-destructive">{errors.customerName.message}</p>}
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
                  <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs shrink-0" onClick={unlinkCustomer}>
                    Change
                  </Button>
                </div>
              ) : isNewCustomer ? (
                <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm dark:border-blue-900 dark:bg-blue-950/40">
                  <UserPlus className="h-4 w-4 mt-0.5 text-blue-600 shrink-0" />
                  <div>
                    <div className="font-medium">New customer</div>
                    <div className="text-xs text-muted-foreground">Saved to Customers when you save this prescription.</div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground pt-2">
                  {customersLoaded
                    ? "Type the mobile number first. Known customers fill in automatically."
                    : "Loading customers…"}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="space-y-2">
              <Label>Gender</Label>
              <RadioGroup
                value={form.watch("customerGender") ?? ""}
                className="flex gap-4 mt-2"
                onValueChange={(v: any) => form.setValue("customerGender", asGender(v))}
              >
                {GENDERS.map((g) => (
                  <div key={g} className="flex items-center space-x-2">
                    <RadioGroupItem value={g} id={`cg-${g}`} />
                    <Label htmlFor={`cg-${g}`}>{g}</Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="customerAge">Age</Label>
                <Input id="customerAge" type="number" min={0} max={120} placeholder="Years" {...form.register("customerAge")} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="customerDob">Date of Birth</Label>
                <Input
                  id="customerDob"
                  type="date"
                  value={form.watch("customerDob") || ""}
                  onChange={(e) => {
                    form.setValue("customerDob", e.target.value);
                    const age = ageFromDob(e.target.value);
                    if (age) form.setValue("customerAge", age);
                  }}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="customerEmail">Email</Label>
              <Input id="customerEmail" type="email" placeholder="Optional" {...form.register("customerEmail")} />
              {errors.customerEmail && <p className="text-xs text-destructive">{errors.customerEmail.message}</p>}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="forSomeoneElse"
                checked={forSomeoneElse}
                onCheckedChange={(checked) => form.setValue("forSomeoneElse", Boolean(checked))}
              />
              <Label htmlFor="forSomeoneElse" className="font-normal">
                This prescription is for someone else (family member)
              </Label>
            </div>
            {forSomeoneElse && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 rounded-md border bg-muted/20 p-4">
                <div className="space-y-2">
                  <Label htmlFor="patientName">Patient Name <span className="text-destructive">*</span></Label>
                  <Input id="patientName" {...form.register("patientName")} className={errors.patientName ? "border-destructive" : ""} />
                  {errors.patientName && <p className="text-xs text-destructive">{errors.patientName.message}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="patientAge">Patient Age</Label>
                  <Input id="patientAge" type="number" min={0} max={120} placeholder="Years" {...form.register("patientAge")} />
                </div>
                <div className="space-y-2">
                  <Label>Patient Gender</Label>
                  <RadioGroup
                    value={form.watch("patientGender") ?? ""}
                    className="flex gap-4 mt-2"
                    onValueChange={(v: any) => form.setValue("patientGender", asGender(v))}
                  >
                    {GENDERS.map((g) => (
                      <div key={g} className="flex items-center space-x-2">
                        <RadioGroupItem value={g} id={`pg-${g}`} />
                        <Label htmlFor={`pg-${g}`}>{g}</Label>
                      </div>
                    ))}
                  </RadioGroup>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Prescription Meta */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-2">
          <Label>Prescription Type</Label>
          <RadioGroup
            value={form.watch("prescriptionType")}
            className="flex gap-4 mt-2"
            onValueChange={(v: any) => form.setValue("prescriptionType", v)}
          >
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="EYEWEAR" id="pt1" />
              <Label htmlFor="pt1">Eyewear</Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="CONTACT_LENS" id="pt2" />
              <Label htmlFor="pt2">Contact Lens</Label>
            </div>
          </RadioGroup>
        </div>
        <div className="space-y-2">
          <Label>Card Description</Label>
          <Input {...form.register("cardDescription")} />
        </div>
        <div className="space-y-2">
          <Label>Count In Eye Testing Records?</Label>
          <RadioGroup
            value={form.watch("countInRecords") ? "Yes" : "No"}
            className="flex gap-4 mt-2"
            onValueChange={(v) => form.setValue("countInRecords", v === "Yes")}
          >
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="Yes" id="c1" />
              <Label htmlFor="c1">Yes</Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="No" id="c2" />
              <Label htmlFor="c2">No</Label>
            </div>
          </RadioGroup>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="space-y-2">
          <Label>Prescription Date & Time</Label>
          <Input
            type="datetime-local"
            value={prescriptionDateTime}
            onChange={(e) => setPrescriptionDateTime(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>Doctor / Optometrist Name</Label>
          <div className="flex gap-2">
            <Select
              value={doctors.some((d) => d.name === form.watch("doctorName")) ? form.watch("doctorName") : ""}
              onValueChange={(v: string | null) => { if (v) form.setValue("doctorName", v, { shouldDirty: true }); }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={doctorsLoading ? "Loading doctors…" : doctors.length ? "Select Doctor" : "No doctors yet"} />
              </SelectTrigger>
              <SelectContent>
                {!doctorsLoading && doctors.length === 0 && (
                  <div className="px-3 py-2 text-sm text-muted-foreground">
                    No doctors found. Add optometrist users under Users, or type the doctor&apos;s name.
                  </div>
                )}
                {doctors.map((d) => (
                  <SelectItem key={d.id} value={d.name}>
                    {d.name}
                    {d.source === "staff" && <span className="ml-2 text-xs text-muted-foreground">(staff)</span>}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input placeholder="Or type name..." {...form.register("doctorName")} />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Referral Code</Label>
          <Input placeholder="Optional" {...form.register("referralCode")} />
        </div>
      </div>

      {/* Power Details Grid */}
      <Card className="border-primary/20 shadow-md">
        <CardHeader className="py-3 bg-primary/5 border-b flex flex-row items-center justify-between">
          <CardTitle className="text-lg text-primary">Power Details</CardTitle>
          <Tabs value={activeTestTab} onValueChange={setActiveTestTab} className="w-full max-w-2xl">
            <TabsList className="grid w-full grid-cols-4 h-auto p-1">
              {TEST_TYPES.map(t => (
                <TabsTrigger key={t.id} value={t.id} className="text-[11px] sm:text-xs py-2 whitespace-normal h-auto text-center leading-tight">
                  {t.label === 'SPECTACLE PRESCRIPTION' ? 'SPECTACLE Rx' : t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="p-0">
          {TEST_TYPES.map((testType) => {
            // Find the correct index in our form array
            const formIndex = testFields.findIndex(f => f.testType === testType.id);
            if (formIndex === -1 || activeTestTab !== testType.id) return null;

            return (
              <div key={testType.id} className="p-4 sm:p-6 overflow-x-auto animate-in fade-in-50">
                <div className="min-w-[640px] space-y-8">
                {/* RIGHT EYE */}
                <div className="space-y-4">
                  <h4 className="font-semibold text-blue-700 flex items-center gap-2">
                    RIGHT EYE (OD)
                  </h4>
                  <div className="grid grid-cols-8 gap-2 text-center text-sm font-medium text-muted-foreground bg-muted py-2 rounded-md">
                    <div className="col-span-2 text-left pl-4">Type</div>
                    <div>SPH</div>
                    <div>CYL</div>
                    <div>AXIS</div>
                    <div>VA</div>
                    <div>PRISM</div>
                    <div>PD</div>
                  </div>

                  {/* DV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Distance Vision (DV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeDv.sph`)} onBlur={() => calculateNV(formIndex, "rightEye")} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeDv.cyl`)} onBlur={() => calculateNV(formIndex, "rightEye")} />
                    <Input placeholder="0-180" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeDv.axis`)} onBlur={() => calculateNV(formIndex, "rightEye")} />
                    <Input placeholder="6/6" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeDv.va`)} />
                    <Input placeholder="e.g. 2Δ" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyePrism`)} />
                    <Input placeholder="30" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyePd`)} />
                  </div>

                  {/* ADD Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Addition (ADD)</div>
                    <Input placeholder="+0.00" className="text-center font-mono bg-blue-50 border-blue-200" {...form.register(`tests.${formIndex}.rightEyeAdd`)} onBlur={() => calculateNV(formIndex, "rightEye")} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Fill ADD to auto-calculate Near Vision</div>
                  </div>

                  {/* NV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Near Vision (NV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.sph`)} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.cyl`)} />
                    <Input placeholder="0-180" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.axis`)} />
                    <Input placeholder="N6" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.va`)} />
                    <div className="col-span-2" />
                  </div>

                  {/* Contact Lens BC/DIA */}
                  {prescriptionType === "CONTACT_LENS" && (
                    <div className="grid grid-cols-8 gap-2 items-center bg-amber-50/40 p-2 rounded border border-amber-200/60">
                      <div className="col-span-2 font-medium text-sm text-amber-700 pl-2">CL: BC / DIA</div>
                      <Input placeholder="e.g. 8.6" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeBc`)} />
                      <Input placeholder="e.g. 14.2" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeDia`)} />
                      <div className="col-span-4 text-xs text-muted-foreground italic">Base Curve / Diameter (Contact Lens)</div>
                    </div>
                  )}
                </div>

                <div className="h-px bg-border w-full my-6"></div>

                {/* LEFT EYE */}
                <div className="space-y-4">
                  <h4 className="font-semibold text-green-700 flex items-center gap-2">
                    LEFT EYE (OS)
                  </h4>
                  <div className="grid grid-cols-8 gap-2 text-center text-sm font-medium text-muted-foreground bg-muted py-2 rounded-md">
                    <div className="col-span-2 text-left pl-4">Type</div>
                    <div>SPH</div>
                    <div>CYL</div>
                    <div>AXIS</div>
                    <div>VA</div>
                    <div>PRISM</div>
                    <div>PD</div>
                  </div>

                  {/* DV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Distance Vision (DV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeDv.sph`)} onBlur={() => calculateNV(formIndex, "leftEye")} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeDv.cyl`)} onBlur={() => calculateNV(formIndex, "leftEye")} />
                    <Input placeholder="0-180" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeDv.axis`)} onBlur={() => calculateNV(formIndex, "leftEye")} />
                    <Input placeholder="6/6" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeDv.va`)} />
                    <Input placeholder="e.g. 2Δ" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyePrism`)} />
                    <Input placeholder="30" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyePd`)} />
                  </div>

                  {/* ADD Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Addition (ADD)</div>
                    <Input placeholder="+0.00" className="text-center font-mono bg-blue-50 border-blue-200" {...form.register(`tests.${formIndex}.leftEyeAdd`)} onBlur={() => calculateNV(formIndex, "leftEye")} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Fill ADD to auto-calculate Near Vision</div>
                  </div>

                  {/* NV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Near Vision (NV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.sph`)} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.cyl`)} />
                    <Input placeholder="0-180" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.axis`)} />
                    <Input placeholder="N6" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.va`)} />
                    <div className="col-span-2" />
                  </div>

                  {/* Contact Lens BC/DIA */}
                  {prescriptionType === "CONTACT_LENS" && (
                    <div className="grid grid-cols-8 gap-2 items-center bg-amber-50/40 p-2 rounded border border-amber-200/60">
                      <div className="col-span-2 font-medium text-sm text-amber-700 pl-2">CL: BC / DIA</div>
                      <Input placeholder="e.g. 8.6" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeBc`)} />
                      <Input placeholder="e.g. 14.2" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeDia`)} />
                      <div className="col-span-4 text-xs text-muted-foreground italic">Base Curve / Diameter (Contact Lens)</div>
                    </div>
                  )}
                </div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Lens Recommendations & Types */}
      <Card>
        <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-4">
            <Label className="text-base font-semibold">Lens Types</Label>
            <div className="grid grid-cols-2 gap-3">
              {LENS_TYPES.map(type => (
                <div key={type} className="flex items-center space-x-2">
                  <Checkbox
                    id={`type-${type}`}
                    checked={form.watch("lensTypes").includes(type)}
                    onCheckedChange={(checked) => {
                      const current = form.getValues("lensTypes");
                      const updated = checked
                        ? [...current, type]
                        : current.filter(t => t !== type);
                      form.setValue("lensTypes", updated);
                    }}
                  />
                  <Label htmlFor={`type-${type}`} className="font-normal">{type}</Label>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <Label className="text-base font-semibold">Lens Recommendations</Label>
            <div className="grid grid-cols-2 gap-3">
              {LENS_RECOMMENDATIONS.map(rec => (
                <div key={rec} className="flex items-center space-x-2">
                  <Checkbox
                    id={`rec-${rec}`}
                    checked={(form.watch("lensRecommendations") || []).includes(rec)}
                    onCheckedChange={(checked) => {
                      const current = form.getValues("lensRecommendations") || [];
                      const updated = checked ? [...current, rec] : current.filter(r => r !== rec);
                      form.setValue("lensRecommendations", updated);
                    }}
                  />
                  <Label htmlFor={`rec-${rec}`} className="font-normal">{rec}</Label>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* General Notes */}
      <Card>
        <CardContent className="pt-6">
          <Label className="text-base font-semibold mb-2 block">Clinical Notes / Comments</Label>
          <Textarea
            placeholder="Any special instructions for lenses, tinting, or general notes..."
            className="h-24 resize-none"
            {...form.register("notes")}
          />
        </CardContent>
      </Card>

      {/* Form Actions */}
      <div className="flex justify-end gap-4 sticky bottom-4 bg-background/80 backdrop-blur p-4 border rounded-lg shadow-sm">
        <Button variant="outline" type="button" onClick={() => router.back()} disabled={isSubmitting}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting} size="lg" className="px-8">
          <CheckCircle className="mr-2 h-5 w-5" />
          {isSubmitting ? "Saving..." : (initialData ? "Update Prescription" : "Save Prescription")}
        </Button>
      </div>
    </form>
  );
}
