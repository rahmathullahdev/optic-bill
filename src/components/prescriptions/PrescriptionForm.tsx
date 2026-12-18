"use client";

import { useState, useEffect, useRef } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { CheckCircle, Copy, ArrowLeftRight, Users } from "lucide-react";
import { Prescription } from "@/types/prescription";
import { PrescriptionService } from "@/services/prescription.service";
import { AppointmentService } from "@/services/appointment.service";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFetch } from "@/hooks/useApi";
import { WalkInCustomerFields, WalkInCustomerValue, GENDERS, asGender, phoneKey, ageFromDob } from "@/components/customers/WalkInCustomerFields";
import { transposeEye } from "@/lib/prescriptions/power";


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
  /** Inter-pupillary distance for both eyes together (reference ERP: "IPD (Total PD)"). */
  totalPd: z.string().optional().nullable(),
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
    patientMobile: z.string().optional(),
    patientEmail: z.string().email("Invalid email").optional().or(z.literal("")),
    patientDob: z.string().optional(),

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
    doctorRegistrationNumber: z.string().optional(),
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
/** Titles the shop puts before a doctor's name; saved as part of the name, e.g. "Mrs. Renjitha". */
const DOCTOR_TITLES = ["Dr.", "Optometrist", "Mr.", "Mrs."];
const TITLE_AT_START = /^(dr|mrs|mr|optometrist)\.?\s+/i;
const doctorTitleOf = (name: string) => DOCTOR_TITLES.find((t) => t.replace(".", "").toLowerCase() === name.match(TITLE_AT_START)?.[1].toLowerCase()) || "";
const withDoctorTitle = (name: string, title: string) => [title, name.replace(TITLE_AT_START, "").trim()].filter(Boolean).join(" ");

/** A typed power or PD as a number; null when blank or not a number. */
const numberIn = (v: unknown) => { const n = parseFloat(String(v ?? "")); return Number.isFinite(n) ? n : null; };
/** A power as the form shows it: +2.50, -1.25, 0.00. */
const signedPower = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2);

const TEST_TYPES = [
  { id: "OLD_LENS", label: "OLD LENS POWER" },
  { id: "AR_READING", label: "AR READING" },
  { id: "MANUAL_TESTING", label: "MANUAL TESTING" },
  { id: "SPECTACLE", label: "SPECTACLE PRESCRIPTION" },
] as const;

export function PrescriptionForm({ initialData }: PrescriptionFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTestTab, setActiveTestTab] = useState<string>("SPECTACLE");
  // datetime-local works in the shop's own time, not UTC. Editing keeps the original date.
  const [prescriptionDateTime, setPrescriptionDateTime] = useState(() => {
    const d = new Date(initialData?.prescriptionDate || initialData?.createdAt || Date.now());
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });

  // Doctors = active optometrist users + every doctor name already used on a prescription
  const { data: doctorsRes, isLoading: doctorsLoading } = useFetch<{ success: boolean; data: { id: string; name: string; source: "staff" | "history"; registrationNumber?: string | null }[] }>("/doctors");
  const doctors = doctorsRes?.data || [];

  const initial = initialData as any;
  const form = useForm<PrescriptionValues>({
    resolver: zodResolver(prescriptionSchema),
    defaultValues: {
      customerId: initialData?.customerId ? String(initialData.customerId) : "",
      customerName: initial?.isForFamilyMember ? initial?.customerName || "" : initial?.patientName || initial?.customerName || "",
      customerPhone: initial?.isForFamilyMember ? initial?.customerPhone || "" : initial?.patientMobile || initial?.customerPhone || "",
      customerEmail: initial?.isForFamilyMember ? "" : initial?.patientEmail || "",
      customerDob: initial?.patientDob ? String(initial.patientDob).split("T")[0] : "",
      customerAge: initial?.isForFamilyMember ? "" : initial?.patientAge || ageFromDob(initial?.patientDob),
      customerGender: initial?.isForFamilyMember ? undefined : asGender(initial?.patientGender),
      forSomeoneElse: Boolean(initial?.isForFamilyMember),
      patientName: initial?.isForFamilyMember ? initial?.patientName || "" : "",
      patientAge: initial?.isForFamilyMember ? initial?.patientAge || "" : "",
      patientGender: initial?.isForFamilyMember ? asGender(initial?.patientGender) : undefined,
      patientMobile: initial?.isForFamilyMember ? initial?.patientMobile || "" : "",
      patientEmail: initial?.isForFamilyMember ? initial?.patientEmail || "" : "",
      patientDob: initial?.isForFamilyMember && initial?.patientDob ? String(initial.patientDob).split("T")[0] : "",
      doctorName: initial?.doctorName || "",
      doctorRegistrationNumber: initial?.doctorRegistrationNumber || "",
      referralCode: initial?.referralCode || "",
      cardDescription: initial?.cardDescription || "",
      notes: initial?.notes || "",
      prescriptionType: initialData?.prescriptionType || "EYEWEAR",
      countInRecords: initialData?.countInRecords ?? true,
      lensTypes: initialData?.lensTypes || [],
      lensRecommendations: initial?.lensRecommendations || [],
      // Saved records hold only the tests that were filled in; every tab still needs a form.
      tests: (["SPECTACLE", "OLD_LENS", "AR_READING", "MANUAL_TESTING"] as const).map(
        (testType) => initialData?.tests?.find((t) => t.testType === testType) || { testType }
      ),
    },
  });

  /** Bridge between react-hook-form and the shared customer block. */
  const walkIn: WalkInCustomerValue = {
    customerId: form.watch("customerId") || "",
    fullName: form.watch("customerName") || "",
    phone: form.watch("customerPhone") || "",
    gender: form.watch("customerGender"),
    age: form.watch("customerAge") || "",
    dob: form.watch("customerDob") || "",
    email: form.watch("customerEmail") || "",
  };
  const onWalkInChange = (next: WalkInCustomerValue) => {
    const validate = { shouldValidate: form.formState.isSubmitted };
    form.setValue("customerId", next.customerId);
    form.setValue("customerName", next.fullName, validate);
    form.setValue("customerPhone", next.phone, validate);
    form.setValue("customerGender", next.gender);
    form.setValue("customerAge", next.age);
    form.setValue("customerDob", next.dob);
    form.setValue("customerEmail", next.email, validate);
  };

  // "Create prescription" from a customer profile passes ?customerId=
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const id = query.get("customerId");
    if (id && !form.getValues("customerId")) form.setValue("customerId", id);
    // "New Rx" on a family member's row in the patient list.
    const patient = query.get("patient");
    if (patient) { form.setValue("forSomeoneElse", true); form.setValue("patientName", patient); }
  }, [form]);

  const forSomeoneElse = form.watch("forSomeoneElse");
  const linkedCustomerId = form.watch("customerId");

  // People saved as patients of this customer or named on earlier prescriptions,
  // offered as one-click picks instead of retyping. Mirrors the reference ERP's
  // "Select Patient" list.
  const [familyPatients, setFamilyPatients] = useState<{ name: string; age?: string; gender?: string; mobile?: string; email?: string; dob?: string }[]>([]);
  useEffect(() => {
    if (!linkedCustomerId) { setFamilyPatients([]); return; }
    let active = true;
    AppointmentService.patients(undefined, linkedCustomerId)
      .then((rows) => {
        if (!active) return;
        setFamilyPatients(rows.filter((r) => !r.self).map((r) => ({
          name: r.patientName,
          age: r.ageYears != null ? String(r.ageYears) : undefined,
          gender: r.gender || undefined,
          mobile: r.phone || undefined,
          email: r.email || undefined,
          dob: r.dateOfBirth ? String(r.dateOfBirth).split("T")[0] : undefined,
        })));
      })
      .catch(() => { if (active) setFamilyPatients([]); });
    return () => { active = false; };
  }, [linkedCustomerId]);

  const pickFamilyPatient = (fp: { name: string; age?: string; gender?: string; mobile?: string; email?: string; dob?: string }) => {
    form.setValue("patientName", fp.name, { shouldValidate: true });
    form.setValue("patientAge", fp.dob ? ageFromDob(fp.dob) : fp.age || "");
    form.setValue("patientGender", asGender(fp.gender));
    form.setValue("patientMobile", fp.mobile || "");
    form.setValue("patientEmail", fp.email || "");
    form.setValue("patientDob", fp.dob || "");
  };

  /** Copies every right-eye value of a test onto the left eye (most Rx are near-symmetric). */
  const copyRightToLeft = (testIndex: number) => {
    const t = form.getValues(`tests.${testIndex}`);
    rememberPdTotal(testIndex);
    form.setValue(`tests.${testIndex}.leftEyeDv`, { ...(t.rightEyeDv || {}) });
    form.setValue(`tests.${testIndex}.leftEyeNv`, { ...(t.rightEyeNv || {}) });
    form.setValue(`tests.${testIndex}.leftEyeAdd`, t.rightEyeAdd || "");
    form.setValue(`tests.${testIndex}.leftEyePd`, t.rightEyePd || "");
    form.setValue(`tests.${testIndex}.leftEyePrism`, t.rightEyePrism || "");
    form.setValue(`tests.${testIndex}.leftEyeBc`, t.rightEyeBc || "");
    form.setValue(`tests.${testIndex}.leftEyeDia`, t.rightEyeDia || "");
    fillPdTotal(testIndex);
    toast.success("Right eye values copied to left eye");
  };

  /** Switches the active test between plus- and minus-cylinder notation. */
  const transposeTest = (testIndex: number) => {
    const t = form.getValues(`tests.${testIndex}`);
    let changed = false;
    for (const key of ["rightEyeDv", "rightEyeNv", "leftEyeDv", "leftEyeNv"] as const) {
      const next = transposeEye(t[key]);
      if (next && next !== t[key]) {
        form.setValue(`tests.${testIndex}.${key}`, next as any);
        changed = true;
      }
    }
    toast[changed ? "success" : "info"](changed ? "Prescription transposed" : "Nothing to transpose (no cylinder entered)");
  };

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
        setNearTooLow((w) => ({ ...w, [`${testIndex}-${eye}`]: false }));
      }
    }

    // Auto-copy CYL and AXIS from DV to NV
    const dvCyl = form.getValues(`tests.${testIndex}.${eye}Dv.cyl`);
    const dvAxis = form.getValues(`tests.${testIndex}.${eye}Dv.axis`);
    if (dvCyl) form.setValue(`tests.${testIndex}.${eye}Nv.cyl`, dvCyl);
    if (dvAxis !== undefined && dvAxis !== null) form.setValue(`tests.${testIndex}.${eye}Nv.axis`, dvAxis);
  };

  // Near power from an outside prescription: ADD is the difference from the distance power.
  const [nearTooLow, setNearTooLow] = useState<Record<string, boolean>>({});
  const calculateAdd = (testIndex: number, eye: "rightEye" | "leftEye") => {
    const dv = numberIn(form.getValues(`tests.${testIndex}.${eye}Dv.sph`));
    const nv = numberIn(form.getValues(`tests.${testIndex}.${eye}Nv.sph`));
    const add = dv === null || nv === null ? null : Math.round((nv - dv) * 100) / 100;
    setNearTooLow((w) => ({ ...w, [`${testIndex}-${eye}`]: add !== null && add <= 0 }));
    if (add === null || add <= 0 || numberIn(form.getValues(`tests.${testIndex}.${eye}Add`)) === add) return;
    form.setValue(`tests.${testIndex}.${eye}Add`, signedPower(add), { shouldDirty: true });
  };

  // IPD (Total PD) = right PD + left PD. A total typed by hand is left alone.
  const pdTotalBefore = useRef<Record<number, string>>({});
  const pdTotalOf = (testIndex: number) => {
    const r = numberIn(form.getValues(`tests.${testIndex}.rightEyePd`));
    const l = numberIn(form.getValues(`tests.${testIndex}.leftEyePd`));
    return r === null || l === null ? "" : String(Math.round((r + l) * 10) / 10);
  };
  const rememberPdTotal = (testIndex: number) => { pdTotalBefore.current[testIndex] = pdTotalOf(testIndex); };
  const fillPdTotal = (testIndex: number) => {
    const next = pdTotalOf(testIndex);
    const total = String(form.getValues(`tests.${testIndex}.totalPd`) ?? "").trim();
    if (next && (total === "" || total === pdTotalBefore.current[testIndex])) form.setValue(`tests.${testIndex}.totalPd`, next, { shouldDirty: true });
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
        patientMobile: forOther ? (values.patientMobile || "").trim() || customer.phone : customer.phone,
        patientEmail: forOther ? values.patientEmail || "" : values.customerEmail || "",
        patientDob: forOther ? (values.patientDob ? new Date(values.patientDob).toISOString() : undefined) : values.customerDob || undefined,
        patientAge: forOther ? (values.patientDob ? ageFromDob(values.patientDob) : values.patientAge) || undefined : values.customerAge || undefined,
        patientGender: forOther ? values.patientGender : values.customerGender,
        isForFamilyMember: forOther,
        doctorName: values.doctorName,
        doctorRegistrationNumber: values.doctorRegistrationNumber || "",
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
          <WalkInCustomerFields
            value={walkIn}
            onChange={onWalkInChange}
            fillOnResolve={!initialData}
            idPrefix="customer"
            errors={{
              phone: errors.customerPhone?.message,
              fullName: errors.customerName?.message,
              email: errors.customerEmail?.message,
            }}
          />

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
                {familyPatients.length > 0 && (
                  <div className="md:col-span-3 flex flex-wrap items-center gap-2" data-testid="family-picker">
                    <span className="text-sm text-muted-foreground flex items-center gap-1"><Users className="h-4 w-4" /> Saved patients:</span>
                    {familyPatients.map((fp) => (
                      <Button key={fp.name} type="button" variant="outline" size="sm" onClick={() => pickFamilyPatient(fp)}>
                        {fp.name}{fp.age ? ` (${fp.age})` : ""}
                      </Button>
                    ))}
                  </div>
                )}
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
                <div className="space-y-2">
                  <Label htmlFor="patientMobile">Patient Mobile</Label>
                  <Input id="patientMobile" inputMode="tel" placeholder="If different from customer" {...form.register("patientMobile")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="patientEmail">Patient Email</Label>
                  <Input id="patientEmail" type="email" placeholder="Optional" {...form.register("patientEmail")} className={errors.patientEmail ? "border-destructive" : ""} />
                  {errors.patientEmail && <p className="text-xs text-destructive">{errors.patientEmail.message}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="patientDob">Patient Date of Birth</Label>
                  <Input id="patientDob" type="date" {...form.register("patientDob")} onChange={(e) => { form.setValue("patientDob", e.target.value); if (e.target.value) form.setValue("patientAge", ageFromDob(e.target.value)); }} />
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
          <div className="flex flex-wrap gap-2">
            <Select value={doctorTitleOf(form.watch("doctorName") || "") || "none"} onValueChange={(v) => v && form.setValue("doctorName", withDoctorTitle(form.getValues("doctorName") || "", v === "none" ? "" : v), { shouldDirty: true })}>
              <SelectTrigger id="doctor-title" aria-label="Title" className="w-32 shrink-0"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No title</SelectItem>
                {DOCTOR_TITLES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select
              value={doctors.some((d) => d.name === form.watch("doctorName")) ? form.watch("doctorName") : ""}
              onValueChange={(v: string | null) => {
                if (!v) return;
                form.setValue("doctorName", v, { shouldDirty: true });
                form.setValue("doctorRegistrationNumber", doctors.find((d) => d.name === v)?.registrationNumber || "");
              }}
            >
              <SelectTrigger className="min-w-40 flex-1">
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
            <Input id="doctorName" className="min-w-40 flex-1" placeholder="Or type name..." {...form.register("doctorName")} />
          </div>
          <Input id="doctorRegistrationNumber" placeholder="Doctor registration no. (optional)" {...form.register("doctorRegistrationNumber")} />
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            id="rx-transpose"
            title="Switch between plus- and minus-cylinder form"
            onClick={() => { const i = testFields.findIndex((f) => f.testType === activeTestTab); if (i >= 0) transposeTest(i); }}
          >
            <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" /> Transpose
          </Button>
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
                    <Input placeholder="30" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyePd`)} onFocus={() => rememberPdTotal(formIndex)} onBlur={() => fillPdTotal(formIndex)} />
                  </div>

                  {/* ADD Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Addition (ADD)</div>
                    <Input placeholder="+0.00" className="text-center font-mono bg-blue-50 border-blue-200" {...form.register(`tests.${formIndex}.rightEyeAdd`)} onBlur={() => calculateNV(formIndex, "rightEye")} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Fill ADD to work out Near Vision, or Near Vision to work out ADD</div>
                  </div>

                  {/* NV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Near Vision (NV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.sph`)} onBlur={() => calculateAdd(formIndex, "rightEye")} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.cyl`)} />
                    <Input placeholder="0-180" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.axis`)} />
                    <Input placeholder="N6" className="text-center font-mono" {...form.register(`tests.${formIndex}.rightEyeNv.va`)} />
                    <div className="col-span-2 text-xs text-amber-700 dark:text-amber-400" data-testid={`near-check-right-${testType.id}`}>{nearTooLow[`${formIndex}-rightEye`] ? "Near power is not more than distance. Check NV, or enter ADD." : null}</div>
                  </div>

                  {/* Total PD (both eyes) */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">IPD (Total PD)</div>
                    <Input id={`total-pd-${testType.id}`} placeholder="e.g. 62" className="text-center font-mono" {...form.register(`tests.${formIndex}.totalPd`)} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Right PD + left PD, filled in when both are entered; can be typed over</div>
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
                    <Button type="button" variant="ghost" size="sm" className="ml-auto h-7 text-xs" id={`copy-od-${testType.id}`} onClick={() => copyRightToLeft(formIndex)}>
                      <Copy className="mr-1 h-3.5 w-3.5" /> Same as right eye
                    </Button>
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
                    <Input placeholder="30" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyePd`)} onFocus={() => rememberPdTotal(formIndex)} onBlur={() => fillPdTotal(formIndex)} />
                  </div>

                  {/* ADD Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Addition (ADD)</div>
                    <Input placeholder="+0.00" className="text-center font-mono bg-blue-50 border-blue-200" {...form.register(`tests.${formIndex}.leftEyeAdd`)} onBlur={() => calculateNV(formIndex, "leftEye")} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Fill ADD to work out Near Vision, or Near Vision to work out ADD</div>
                  </div>

                  {/* NV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Near Vision (NV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.sph`)} onBlur={() => calculateAdd(formIndex, "leftEye")} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.cyl`)} />
                    <Input placeholder="0-180" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.axis`)} />
                    <Input placeholder="N6" className="text-center font-mono" {...form.register(`tests.${formIndex}.leftEyeNv.va`)} />
                    <div className="col-span-2 text-xs text-amber-700 dark:text-amber-400" data-testid={`near-check-left-${testType.id}`}>{nearTooLow[`${formIndex}-leftEye`] ? "Near power is not more than distance. Check NV, or enter ADD." : null}</div>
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
