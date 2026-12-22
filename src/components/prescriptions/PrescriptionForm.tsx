"use client";

import { useState, useEffect } from "react";
import { useForm, useFieldArray, type FieldErrors, type FieldPath } from "react-hook-form";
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
import { transposeEye, testHasDetails, RX_DETAILS_REQUIRED, powerIssues, normalizeTest, signedPower, DIOPTRE_RE } from "@/lib/prescriptions/power";


const eyeMeasurementSchema = z.object({
  sph: z.string().optional().nullable(),
  cyl: z.string().optional().nullable(),
  axis: z.union([z.string(), z.number()]).optional().nullable(),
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
    doctorTitle: z.string().optional(),
    doctorName: z.string().optional(),
    doctorRegistrationNumber: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.forSomeoneElse && !(v.patientName || "").trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["patientName"], message: "Patient name is required" });
    }
    // Letters in a power box, or a distance row without SPH/CYL/AXIS, stop the save (Bugs 21, 22).
    v.tests.forEach((test, i) => {
      for (const issue of powerIssues(test)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["tests", i, ...issue.field.split(".")], message: issue.message });
      }
    });
  });

type PrescriptionValues = z.infer<typeof prescriptionSchema>;

interface PrescriptionFormProps {
  initialData?: Prescription;
}

const LENS_TYPES = ["Constant Use", "Reading Wear", "Distance Wear", "Single Vision", "Progressive", "Bifocal"];
const LENS_RECOMMENDATIONS = ["Hard Coating", "Anti-Reflection", "Blue Cut", "Photochromic", "Transition", "Polycarbonate"];
/** Titles the shop puts before a doctor's name. The title has its own box (as in the
 *  reference ERP) and is saved in front of the name, e.g. "Mrs. Renjitha". */
const DOCTOR_TITLES = ["Dr.", "Optometrist", "Mr.", "Mrs.", "Ms."];
const TITLE_AT_START = /^(dr|mrs|mr|ms|optometrist)(?:\.\s*|\s+|$)/i;
/** "Dr. Asha" → { title: "Dr.", name: "Asha" }; a name without a title keeps title "". */
const splitDoctorName = (full: string) => {
  const m = full.trim().match(TITLE_AT_START);
  const title = m ? DOCTOR_TITLES.find((t) => t.replace(".", "").toLowerCase() === m[1].toLowerCase()) || "" : "";
  return { title, name: m ? full.trim().slice(m[0].length).trim() : full.trim() };
};
const withDoctorTitle = (name: string, title: string) => [title, name.trim()].filter(Boolean).join(" ");

/** A typed power or PD as a number; null when blank or not a number. */
const numberIn = (v: unknown) => { const n = parseFloat(String(v ?? "")); return Number.isFinite(n) ? n : null; };
/** What may be typed into each kind of reading box (Bug 21): letters never reach a number box. */
type BoxKind = "power" | "axis" | "measure" | "text";
const BOX_CHARS: Partial<Record<BoxKind, RegExp>> = { power: /^[0-9+.\-]+$/, axis: /^[0-9]+$/, measure: /^[0-9.]+$/ };
const BOX_MODE: Partial<Record<BoxKind, "decimal" | "numeric">> = { power: "decimal", axis: "numeric", measure: "decimal" };
/** Collects the messages of a nested react-hook-form error object. */
const errorMessages = (node: unknown, out: string[] = []): string[] => {
  if (!node || typeof node !== "object") return out;
  const n = node as Record<string, unknown>;
  if (typeof n.message === "string") { out.push(n.message); return out; }
  for (const v of Object.values(n)) errorMessages(v, out);
  return out;
};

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
      doctorTitle: splitDoctorName(initial?.doctorName || "").title,
      doctorName: splitDoctorName(initial?.doctorName || "").name,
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
    form.setValue(`tests.${testIndex}.leftEyeDv`, { ...(t.rightEyeDv || {}) });
    form.setValue(`tests.${testIndex}.leftEyeNv`, { ...(t.rightEyeNv || {}) });
    form.setValue(`tests.${testIndex}.leftEyeAdd`, t.rightEyeAdd || "");
    form.setValue(`tests.${testIndex}.leftEyePd`, t.rightEyePd || "");
    form.setValue(`tests.${testIndex}.leftEyePrism`, t.rightEyePrism || "");
    form.setValue(`tests.${testIndex}.leftEyeBc`, t.rightEyeBc || "");
    form.setValue(`tests.${testIndex}.leftEyeDia`, t.rightEyeDia || "");
    calculateTotalPD(testIndex);
    showNearCheck(testIndex, "leftEye", !!nearTooLow[`${testIndex}-rightEye`]);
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

  // Power rules follow the reference ERP: NV = DV + ADD, ADD = NV − DV, and near
  // CYL/AXIS follow distance whenever there is a near power.
  const [nearTooLow, setNearTooLow] = useState<Record<string, boolean>>({});
  const showNearCheck = (testIndex: number, eye: "rightEye" | "leftEye", on: boolean) =>
    setNearTooLow((w) => (w[`${testIndex}-${eye}`] === on ? w : { ...w, [`${testIndex}-${eye}`]: on }));

  /** Near CYL/AXIS copy distance when a near power is entered, and are cleared when it is not. */
  const copyPowerData = (testIndex: number, eye: "rightEye" | "leftEye") => {
    const nvSph = String(form.getValues(`tests.${testIndex}.${eye}Nv.sph`) ?? "").trim();
    if (!nvSph) {
      form.setValue(`tests.${testIndex}.${eye}Nv.cyl`, "");
      form.setValue(`tests.${testIndex}.${eye}Nv.axis`, "" as any);
      return;
    }
    const dvCyl = form.getValues(`tests.${testIndex}.${eye}Dv.cyl`);
    const dvAxis = form.getValues(`tests.${testIndex}.${eye}Dv.axis`);
    form.setValue(`tests.${testIndex}.${eye}Nv.axis`, (dvAxis ?? "") as any);
    if (dvCyl) form.setValue(`tests.${testIndex}.${eye}Nv.cyl`, dvCyl);
  };

  /** ADD typed: NV = DV + ADD. */
  const calculateNV = (testIndex: number, eye: "rightEye" | "leftEye") => {
    const dv = numberIn(form.getValues(`tests.${testIndex}.${eye}Dv.sph`));
    const add = numberIn(form.getValues(`tests.${testIndex}.${eye}Add`));
    if (dv !== null && add !== null) {
      form.setValue(`tests.${testIndex}.${eye}Nv.sph`, signedPower(Math.round((dv + add) * 100) / 100), { shouldDirty: true });
      showNearCheck(testIndex, eye, add <= 0);
    }
    copyPowerData(testIndex, eye);
  };

  /** NV typed (e.g. from an outside prescription): ADD = NV − DV. */
  const calculateAdd = (testIndex: number, eye: "rightEye" | "leftEye") => {
    const dv = numberIn(form.getValues(`tests.${testIndex}.${eye}Dv.sph`));
    const nv = numberIn(form.getValues(`tests.${testIndex}.${eye}Nv.sph`));
    if (dv !== null && nv !== null) {
      const add = Math.round((nv - dv) * 100) / 100;
      form.setValue(`tests.${testIndex}.${eye}Add`, signedPower(add), { shouldDirty: true });
      showNearCheck(testIndex, eye, add <= 0);
    } else {
      showNearCheck(testIndex, eye, false);
    }
    copyPowerData(testIndex, eye);
  };

  /** DV SPH typed: an ADD already there keeps its value and moves NV; with only NV there, ADD is worked out. */
  const distanceChanged = (testIndex: number, eye: "rightEye" | "leftEye") => {
    if (numberIn(form.getValues(`tests.${testIndex}.${eye}Add`)) !== null) calculateNV(testIndex, eye);
    else calculateAdd(testIndex, eye);
  };

  /** IPD (Total PD) = right PD + left PD, worked out whenever either PD changes. */
  const calculateTotalPD = (testIndex: number) => {
    const r = numberIn(form.getValues(`tests.${testIndex}.rightEyePd`)) ?? 0;
    const l = numberIn(form.getValues(`tests.${testIndex}.leftEyePd`)) ?? 0;
    const total = Math.round((r + l) * 10) / 10;
    form.setValue(`tests.${testIndex}.totalPd`, total ? String(total) : "", { shouldDirty: true });
  };
  /** Only the total known (both PDs blank): half of it goes to each eye. */
  const calculateLeftRightPD = (testIndex: number) => {
    const total = numberIn(form.getValues(`tests.${testIndex}.totalPd`));
    const blank = (k: "rightEyePd" | "leftEyePd") => String(form.getValues(`tests.${testIndex}.${k}`) ?? "").trim() === "";
    if (total === null || !blank("rightEyePd") || !blank("leftEyePd")) return;
    const half = String(Math.round((total / 2) * 100) / 100);
    form.setValue(`tests.${testIndex}.rightEyePd`, half, { shouldDirty: true });
    form.setValue(`tests.${testIndex}.leftEyePd`, half, { shouldDirty: true });
  };

  /** A typed power tidied to +1.25 / -0.50 on leaving the box, when it is a number. */
  const tidyPower = (name: FieldPath<PrescriptionValues>) => {
    const raw = String(form.getValues(name) ?? "").trim();
    if (!DIOPTRE_RE.test(raw)) return;
    const tidy = signedPower(Math.round(parseFloat(raw) * 100) / 100);
    if (tidy !== raw) form.setValue(name, tidy, { shouldValidate: form.formState.isSubmitted });
  };

  /**
   * Props for one reading box: registered with the form, letters kept out as they are
   * typed or pasted, powers tidied on blur, and a red border once it fails validation.
   */
  const box = (name: FieldPath<PrescriptionValues>, kind: BoxKind, after?: () => void) => {
    const reg = form.register(name);
    const allowed = BOX_CHARS[kind];
    const invalid = !!form.getFieldState(name, form.formState).error;
    return {
      ...reg,
      inputMode: BOX_MODE[kind],
      "aria-invalid": invalid || undefined,
      onBeforeInput: allowed
        ? (e: React.FormEvent<HTMLInputElement>) => {
            const ev = e.nativeEvent as InputEvent;
            const data = ev.data ?? ev.dataTransfer?.getData("text") ?? "";
            if (data && !allowed.test(data)) e.preventDefault();
          }
        : undefined,
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
        if (kind === "power") tidyPower(name);
        void reg.onBlur(e);
        after?.();
      },
    };
  };

  /** The messages for one eye of one test (shown under that eye's rows). */
  const eyeMessages = (errs: FieldErrors<PrescriptionValues>, testIndex: number, eye: "rightEye" | "leftEye") => {
    const t = (errs.tests as unknown as Record<string, unknown>[] | undefined)?.[testIndex];
    if (!t) return [] as string[];
    const out: string[] = [];
    for (const [k, v] of Object.entries(t)) if (k.startsWith(eye)) errorMessages(v, out);
    return out;
  };

  /** A failed save: open the tab with the first bad reading, say what is wrong, and put the cursor there. */
  const onInvalid = (errs: FieldErrors<PrescriptionValues>) => {
    const tests = errs.tests as unknown as Record<string, unknown>[] | undefined;
    if (!tests) return;
    const i = Object.keys(tests).map(Number).find((k) => tests[k]);
    if (i === undefined) return;
    setActiveTestTab(form.getValues(`tests.${i}.testType`));
    const message = eyeMessages(errs, i, "rightEye")[0] || eyeMessages(errs, i, "leftEye")[0] || errorMessages(tests[i])[0];
    if (message) toast.error(message);
    setTimeout(() => {
      const bad = document.querySelector<HTMLInputElement>(`input[name^="tests.${i}."][aria-invalid="true"]`);
      bad?.scrollIntoView({ block: "center" });
      bad?.focus();
    }, 50);
  };

  const onSubmit = async (values: PrescriptionValues) => {
    // Only tests with readings are saved. A prescription with no readings at all
    // is not saved (Bug 19): take the user to the eye powers instead.
    const activeTests = values.tests?.filter(testHasDetails) || [];
    if (activeTests.length === 0) {
      toast.error(RX_DETAILS_REQUIRED);
      setActiveTestTab("SPECTACLE");
      const index = form.getValues("tests").findIndex((t) => t.testType === "SPECTACLE");
      setTimeout(() => {
        const box = document.querySelector<HTMLInputElement>(`input[name="tests.${index}.rightEyeDv.sph"]`);
        box?.scrollIntoView({ block: "center" });
        box?.focus();
      }, 50);
      return;
    }
    setIsSubmitting(true);
    try {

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
        // A title typed into the name box ("Dr Asha") counts when the title box is empty.
        doctorName: (() => {
          const typed = splitDoctorName(values.doctorName || "");
          return withDoctorTitle(typed.name, values.doctorTitle || typed.title);
        })(),
        doctorRegistrationNumber: values.doctorRegistrationNumber || "",
        referralCode: values.referralCode,
        prescriptionType: values.prescriptionType,
        cardDescription: values.cardDescription,
        countInRecords: values.countInRecords,
        lensTypes: values.lensTypes,
        lensRecommendations: values.lensRecommendations,
        notes: values.notes,
        tests: activeTests.map(normalizeTest),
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
    <form
      // The form has no submit button, so Enter or a phone keyboard's Go key never
      // submits it; only a click on Save does (as in the reference ERP).
      onSubmit={(e) => e.preventDefault()}
      // Enter in a box does not save (as in the reference ERP); only the Save button does.
      // Boxes in pop-ups belong to their own form (or none) and keep their Enter.
      onKeyDown={(e) => {
        const t = e.target as HTMLInputElement;
        if (e.key === "Enter" && t.tagName === "INPUT" && t.form === e.currentTarget && t.type !== "submit" && t.type !== "button") e.preventDefault();
      }}
      className="space-y-6 w-full pb-20"
    >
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
            <Select value={form.watch("doctorTitle") || "none"} onValueChange={(v) => v && form.setValue("doctorTitle", v === "none" ? "" : v, { shouldDirty: true })}>
              <SelectTrigger id="doctor-title" aria-label="Title" className="w-32 shrink-0"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No title</SelectItem>
                {DOCTOR_TITLES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select
              value={doctors.find((d) => {
                const name = (form.watch("doctorName") || "").trim().toLowerCase();
                return !!name && splitDoctorName(d.name).name.toLowerCase() === name;
              })?.name || ""}
              onValueChange={(v: string | null) => {
                if (!v) return;
                // Picking a doctor fills title, name and registration number (reference ERP).
                const picked = splitDoctorName(v);
                if (picked.title) form.setValue("doctorTitle", picked.title, { shouldDirty: true });
                form.setValue("doctorName", picked.name, { shouldDirty: true });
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
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto p-1">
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
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeDv.sph`, "power", () => distanceChanged(formIndex, "rightEye"))} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeDv.cyl`, "power", () => copyPowerData(formIndex, "rightEye"))} />
                    <Input placeholder="0-180" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeDv.axis`, "axis", () => copyPowerData(formIndex, "rightEye"))} />
                    <Input placeholder="6/6" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeDv.va`, "text")} />
                    <Input placeholder="e.g. 2Δ" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyePrism`, "text")} />
                    <Input placeholder="30" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyePd`, "measure", () => calculateTotalPD(formIndex))} />
                  </div>

                  {/* ADD Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Addition (ADD)</div>
                    <Input placeholder="+0.00" className="text-center font-mono bg-blue-50 border-blue-200" {...box(`tests.${formIndex}.rightEyeAdd`, "power", () => calculateNV(formIndex, "rightEye"))} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Fill ADD to work out Near Vision, or Near Vision to work out ADD</div>
                  </div>

                  {/* NV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Near Vision (NV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeNv.sph`, "power", () => calculateAdd(formIndex, "rightEye"))} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeNv.cyl`, "power")} />
                    <Input placeholder="0-180" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeNv.axis`, "axis")} />
                    <Input placeholder="N6" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeNv.va`, "text")} />
                    <div className="col-span-2 text-xs text-amber-700 dark:text-amber-400" data-testid={`near-check-right-${testType.id}`}>{nearTooLow[`${formIndex}-rightEye`] ? "ADD should be more than 0. Check NV and DV." : null}</div>
                  </div>
                  {eyeMessages(errors, formIndex, "rightEye").length > 0 && (
                    <ul className="text-xs text-destructive pl-2 space-y-0.5" data-testid={`power-errors-right-${testType.id}`}>
                      {eyeMessages(errors, formIndex, "rightEye").map((m) => <li key={m}>{m}</li>)}
                    </ul>
                  )}

                  {/* Total PD (both eyes) */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">IPD (Total PD)</div>
                    <Input id={`total-pd-${testType.id}`} placeholder="e.g. 62" className="text-center font-mono" {...box(`tests.${formIndex}.totalPd`, "measure", () => calculateLeftRightPD(formIndex))} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Right PD + left PD, worked out when either changes. Typed first, it is split between both eyes</div>
                  </div>
                  {errors.tests?.[formIndex]?.totalPd?.message && <p className="text-xs text-destructive pl-2">{errors.tests[formIndex]?.totalPd?.message}</p>}

                  {/* Contact Lens BC/DIA */}
                  {prescriptionType === "CONTACT_LENS" && (
                    <div className="grid grid-cols-8 gap-2 items-center bg-amber-50/40 p-2 rounded border border-amber-200/60">
                      <div className="col-span-2 font-medium text-sm text-amber-700 pl-2">CL: BC / DIA</div>
                      <Input placeholder="e.g. 8.6" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeBc`, "measure")} />
                      <Input placeholder="e.g. 14.2" className="text-center font-mono" {...box(`tests.${formIndex}.rightEyeDia`, "measure")} />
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
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeDv.sph`, "power", () => distanceChanged(formIndex, "leftEye"))} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeDv.cyl`, "power", () => copyPowerData(formIndex, "leftEye"))} />
                    <Input placeholder="0-180" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeDv.axis`, "axis", () => copyPowerData(formIndex, "leftEye"))} />
                    <Input placeholder="6/6" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeDv.va`, "text")} />
                    <Input placeholder="e.g. 2Δ" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyePrism`, "text")} />
                    <Input placeholder="30" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyePd`, "measure", () => calculateTotalPD(formIndex))} />
                  </div>

                  {/* ADD Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Addition (ADD)</div>
                    <Input placeholder="+0.00" className="text-center font-mono bg-blue-50 border-blue-200" {...box(`tests.${formIndex}.leftEyeAdd`, "power", () => calculateNV(formIndex, "leftEye"))} />
                    <div className="col-span-5 text-xs text-muted-foreground pl-2 italic">Fill ADD to work out Near Vision, or Near Vision to work out ADD</div>
                  </div>

                  {/* NV Row */}
                  <div className="grid grid-cols-8 gap-2 items-center">
                    <div className="col-span-2 font-medium text-sm text-muted-foreground pl-2">Near Vision (NV)</div>
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeNv.sph`, "power", () => calculateAdd(formIndex, "leftEye"))} />
                    <Input placeholder="±0.00" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeNv.cyl`, "power")} />
                    <Input placeholder="0-180" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeNv.axis`, "axis")} />
                    <Input placeholder="N6" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeNv.va`, "text")} />
                    <div className="col-span-2 text-xs text-amber-700 dark:text-amber-400" data-testid={`near-check-left-${testType.id}`}>{nearTooLow[`${formIndex}-leftEye`] ? "ADD should be more than 0. Check NV and DV." : null}</div>
                  </div>
                  {eyeMessages(errors, formIndex, "leftEye").length > 0 && (
                    <ul className="text-xs text-destructive pl-2 space-y-0.5" data-testid={`power-errors-left-${testType.id}`}>
                      {eyeMessages(errors, formIndex, "leftEye").map((m) => <li key={m}>{m}</li>)}
                    </ul>
                  )}

                  {/* Contact Lens BC/DIA */}
                  {prescriptionType === "CONTACT_LENS" && (
                    <div className="grid grid-cols-8 gap-2 items-center bg-amber-50/40 p-2 rounded border border-amber-200/60">
                      <div className="col-span-2 font-medium text-sm text-amber-700 pl-2">CL: BC / DIA</div>
                      <Input placeholder="e.g. 8.6" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeBc`, "measure")} />
                      <Input placeholder="e.g. 14.2" className="text-center font-mono" {...box(`tests.${formIndex}.leftEyeDia`, "measure")} />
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
        <Button type="button" onClick={form.handleSubmit(onSubmit, onInvalid)} disabled={isSubmitting} size="lg" className="px-8">
          <CheckCircle className="mr-2 h-5 w-5" />
          {isSubmitting ? "Saving..." : (initialData ? "Update Prescription" : "Save Prescription")}
        </Button>
      </div>
    </form>
  );
}
