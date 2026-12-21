"use client";

import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ApiCustomer } from "@/types/customer";
import { CustomField } from "@/types/custom-field";
import { CustomerService } from "@/services/customer.service";
import { SettingsService, type ApiSettings } from "@/services/settings.service";
import { useServed, type Served } from "@/lib/served";
import { DynamicFieldRenderer } from "@/components/products/DynamicFieldRenderer";
import { buildDynamicSchema } from "@/lib/dynamic-schema";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { OpticsLoader } from "@/components/ui/optics-loader";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiMasterItem, MasterService } from "@/services/master.service";
import { CUSTOMER_REQUIRED_FIELDS } from "@/lib/settings/shop";

const GENDERS = ["Male", "Female", "Other"] as const;

/** Age today from the date of birth, or from the age recorded at a visit plus the years since. */
function currentAge(c?: ApiCustomer): string {
  if (!c) return "";
  if (c.dateOfBirth) {
    const dob = new Date(c.dateOfBirth);
    if (!Number.isNaN(dob.getTime())) {
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      const m = now.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
      return String(Math.max(0, age));
    }
  }
  const rec = c as any;
  if (typeof rec.ageYears !== "number") return "";
  const since = rec.ageRecordedAt ? new Date(rec.ageRecordedAt) : null;
  const elapsed = since && !Number.isNaN(since.getTime()) ? Math.floor((Date.now() - since.getTime()) / (365.25 * 24 * 3600 * 1000)) : 0;
  return String(rec.ageYears + elapsed);
}

const baseCustomerSchema = z.object({
  fullName: z.string().min(2, "Name is required"),
  phone: z.string().min(6, "Phone number is required"),
  phone2: z.string().optional(),
  city: z.string().optional(),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  address: z.string().optional(),
  notes: z.string().optional(),
  gender: z.string().optional(),
  age: z.string().optional(),
  customerCategory: z.string().optional(),
  dateOfBirth: z.string().optional(),
  anniversaryDate: z.string().optional(),
  isDnd: z.boolean().default(false),
  labels: z.string().optional(), // We'll parse this to array on submit
  referredBy: z.string().optional(),
  isActive: z.boolean().default(true),
  customFields: z.record(z.any()).optional(),
});

interface CustomerFormInnerProps {
  initialData?: ApiCustomer;
  customFields: CustomField[];
  requiredFields: string[];
}

function CustomerFormInner({ initialData, customFields, requiredFields }: CustomerFormInnerProps) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const isEditMode = !!initialData;
  const dynamicSchema = buildDynamicSchema(baseCustomerSchema, customFields);
  type DynamicCustomerValues = z.infer<typeof dynamicSchema>;

  const [categories, setCategories] = useState<ApiMasterItem[]>([]);
  useEffect(() => {
    MasterService.list("customerCategory").then(setCategories).catch(() => setCategories([]));
  }, []);

  // Fields the shop made compulsory in Settings, on top of name and mobile.
  const needs = (key: string) => requiredFields.includes(key);
  const schema = dynamicSchema.superRefine((values: any, ctx) => {
    for (const f of CUSTOMER_REQUIRED_FIELDS) {
      const filled = String(values[f.key] ?? "").trim() || (f.key === "age" && values.dateOfBirth);
      if (needs(f.key) && !filled) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [f.key], message: `${f.label} is required` });
    }
  });
  const form = useForm<DynamicCustomerValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: initialData?.fullName || "",
      phone: initialData?.phone || "",
      phone2: initialData?.phone2 || "",
      city: initialData?.city || "",
      email: initialData?.email || "",
      address: initialData?.address || "",
      notes: initialData?.notes || "",
      gender: initialData?.gender || "",
      age: currentAge(initialData),
      customerCategory: (initialData as any)?.customerCategory || "",
      dateOfBirth: initialData?.dateOfBirth ? new Date(initialData.dateOfBirth).toISOString().split('T')[0] : "",
      anniversaryDate: initialData?.anniversaryDate ? new Date(initialData.anniversaryDate).toISOString().split('T')[0] : "",
      isDnd: initialData?.isDnd ?? false,
      labels: initialData?.labels ? initialData.labels.join(", ") : "",
      referredBy: initialData?.referredBy || undefined,
      isActive: initialData?.isActive ?? true,
      customFields: initialData?.customFields || {},
    },
  });

  const onSubmit = async (values: DynamicCustomerValues) => {
    setIsSaving(true);
    setError(null);
    try {
      const payload: Record<string, any> = {
        name: values.fullName.trim(),
        phone: values.phone.trim(),
        isActive: values.isActive,
        customFields: values.customFields || {},
      };

      // Sent even when empty, so clearing a field on an existing customer is saved.
      for (const key of ["phone2", "city", "email", "address", "notes"] as const) {
        const text = String(values[key] || "").trim();
        if (text || isEditMode) payload[key] = text || null;
      }

      payload.gender = values.gender || null;
      payload.customerCategory = values.customerCategory || null;

      if (values.dateOfBirth) {
        payload.dateOfBirth = new Date(values.dateOfBirth).toISOString();
        payload.ageYears = null;
        payload.ageRecordedAt = null;
      } else {
        payload.dateOfBirth = null;
        const age = parseInt(String(values.age || ""), 10);
        if (Number.isFinite(age) && age >= 0 && String(age) !== currentAge(initialData)) {
          payload.ageYears = age;
          payload.ageRecordedAt = new Date().toISOString();
        } else if (!values.age) {
          payload.ageYears = null;
          payload.ageRecordedAt = null;
        }
      }

      if (values.anniversaryDate || isEditMode) {
        payload.anniversaryDate = values.anniversaryDate ? new Date(values.anniversaryDate).toISOString() : null;
      }

      if (values.labels && values.labels.trim() !== "") {
        payload.labels = values.labels.split(",").map((s: string) => s.trim()).filter((s: string) => s !== "");
      } else {
        payload.labels = [];
      }

      payload.isDnd = values.isDnd;
      
      if (values.referredBy) {
        payload.referredBy = values.referredBy;
      }

      if (isEditMode && initialData) {
        await CustomerService.updateCustomer(initialData.id, payload);
      } else {
        await CustomerService.createCustomer(payload);
      }
      router.push("/customers");
      router.refresh();
    } catch (err: any) {
      setError(err.message || "An error occurred while saving.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8 max-w-4xl">
      {error && (
        <div className="p-4 rounded-md bg-destructive/10 text-destructive border border-destructive/20">
          {error}
        </div>
      )}

      {/* Basic Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label>Full Name <span className="text-destructive">*</span></Label>
          <Input {...form.register("fullName")} placeholder="John Doe" />
          {form.formState.errors.fullName && <p className="text-xs text-destructive">{form.formState.errors.fullName.message as string}</p>}
        </div>
        <div className="space-y-2">
          <Label>Phone <span className="text-destructive">*</span></Label>
          <Input {...form.register("phone")} placeholder="+1 555-0100" />
          {form.formState.errors.phone && <p className="text-xs text-destructive">{form.formState.errors.phone.message as string}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="customer-phone2">Mobile No 2 {needs("phone2") && <span className="text-destructive">*</span>}</Label>
          <Input id="customer-phone2" {...form.register("phone2")} inputMode="tel" placeholder={needs("phone2") ? undefined : "Optional"} />
          {form.formState.errors.phone2 && <p className="text-xs text-destructive">{form.formState.errors.phone2.message as string}</p>}
        </div>
        <div className="space-y-2">
          <Label>Email {needs("email") && <span className="text-destructive">*</span>}</Label>
          <Input {...form.register("email")} type="email" placeholder="john@example.com" />
          {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message as string}</p>}
        </div>
        <div className="space-y-2">
          <Label>Address {needs("address") && <span className="text-destructive">*</span>}</Label>
          <Input {...form.register("address")} placeholder="123 Main St..." />
          {form.formState.errors.address && <p className="text-xs text-destructive">{form.formState.errors.address.message as string}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="customer-city">City {needs("city") && <span className="text-destructive">*</span>}</Label>
          <Input id="customer-city" {...form.register("city")} />
          {form.formState.errors.city && <p className="text-xs text-destructive">{form.formState.errors.city.message as string}</p>}
        </div>
        <div className="space-y-2">
          <Label>Gender {needs("gender") && <span className="text-destructive">*</span>}</Label>
          <Controller
            control={form.control}
            name="gender"
            render={({ field }) => (
              <RadioGroup value={field.value || ""} onValueChange={(v: any) => field.onChange(v || "")} className="flex gap-4 mt-2">
                {GENDERS.map((g) => (
                  <div key={g} className="flex items-center space-x-2">
                    <RadioGroupItem value={g} id={`customer-gender-${g}`} />
                    <Label htmlFor={`customer-gender-${g}`}>{g}</Label>
                  </div>
                ))}
              </RadioGroup>
            )}
          />
          {form.formState.errors.gender && <p className="text-xs text-destructive">{form.formState.errors.gender.message as string}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="customer-age">Age {needs("age") && <span className="text-destructive">*</span>}</Label>
            <Input
              id="customer-age"
              type="number"
              min={0}
              max={120}
              placeholder="Years"
              disabled={!!form.watch("dateOfBirth")}
              {...form.register("age")}
            />
            <p className="text-[11px] text-muted-foreground">Filled from date of birth when that is known.</p>
            {form.formState.errors.age && <p className="text-xs text-destructive">{form.formState.errors.age.message as string}</p>}
          </div>
          <div className="space-y-2">
            <Label>Customer Category {needs("customerCategory") && <span className="text-destructive">*</span>}</Label>
            <Controller
              control={form.control}
              name="customerCategory"
              render={({ field }) => (
                <Select value={field.value || ""} onValueChange={(v) => field.onChange(v || "")}>
                  <SelectTrigger id="customer-category" className="w-full">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {field.value && !categories.some((c) => c.name === field.value) && <SelectItem value={field.value}>{field.value}</SelectItem>}
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.name}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {form.formState.errors.customerCategory && <p className="text-xs text-destructive">{form.formState.errors.customerCategory.message as string}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Notes</Label>
        <Textarea {...form.register("notes")} placeholder="Special preferences or notes..." className="min-h-[80px]" />
      </div>

      {/* CRM Features */}
      <div>
        <h3 className="text-lg font-medium border-b border-border pb-2 mb-4">Marketing & CRM</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <Label>Date of Birth</Label>
            <Input {...form.register("dateOfBirth")} type="date" />
          </div>
          <div className="space-y-2">
            <Label>Anniversary Date</Label>
            <Input {...form.register("anniversaryDate")} type="date" />
          </div>
          <div className="space-y-2">
            <Label>Customer Labels</Label>
            <Input {...form.register("labels")} placeholder="VIP, Retail, Wholesale (comma separated)" />
          </div>
          <div className="space-y-2">
            <Label>Referred By (Customer ID / Code)</Label>
            <Input 
              {...form.register("referredBy")} 
              type="text" 
              placeholder="Customer ID or code" 
            />
          </div>
        </div>
      </div>

      {/* Dynamic Fields */}
      {customFields.length > 0 && (
        <div>
          <h3 className="text-lg font-medium border-b border-border pb-2 mb-4">Additional Details</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {customFields.map((field) => (
              <div key={field.id} className={field.type === "TEXTAREA" ? "md:col-span-3 space-y-2" : "space-y-2"}>
                {field.type !== "CHECKBOX" && (
                  <Label>
                    {field.name} {field.isRequired && <span className="text-destructive">*</span>}
                  </Label>
                )}
                <Controller
                  control={form.control}
                  name={`customFields.${field.id}` as any}
                  render={({ field: controllerField }) => (
                    <DynamicFieldRenderer 
                      fieldDef={field}
                      value={controllerField.value}
                      onChange={controllerField.onChange}
                    />
                  )}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between p-4 border border-border rounded-lg bg-card">
          <div className="space-y-0.5">
            <Label>Do Not Disturb (DND)</Label>
            <p className="text-xs text-muted-foreground">Opt out of promotional marketing messages (SMS/Email).</p>
          </div>
          <Controller
            control={form.control}
            name="isDnd"
            render={({ field }) => (
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            )}
          />
        </div>

        <div className="flex items-center justify-between p-4 border border-border rounded-lg bg-card">
          <div className="space-y-0.5">
            <Label>Active Status</Label>
            <p className="text-xs text-muted-foreground">Inactive customers will not be available for new transactions.</p>
          </div>
          <Controller
            control={form.control}
            name="isActive"
            render={({ field }) => (
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            )}
          />
        </div>
      </div>

      <div className="flex justify-end space-x-4">
        <Button variant="outline" type="button" onClick={() => router.back()} disabled={isSaving}>Cancel</Button>
        <Button type="submit" disabled={isSaving}>
          {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {initialData ? "Save Changes" : "Create Customer"}
        </Button>
      </div>
    </form>
  );
}

export interface CustomerFormProps {
  initialData?: ApiCustomer;
  /** Shop settings loaded with the page on the server (lib/served); the form asks again only when they cannot stand. */
  settings?: Served<ApiSettings> | null;
}

export function CustomerForm({ initialData, settings }: CustomerFormProps) {
  const { data: servedSettings, fresh } = useServed(settings);
  const [customFields, setCustomFields] = useState<CustomField[]>(() => servedSettings?.customFieldDefinitions?.customers || []);
  const [requiredFields, setRequiredFields] = useState<string[]>(() => servedSettings?.customerRequiredFields || []);
  const [isLoading, setIsLoading] = useState(!servedSettings);

  useEffect(() => {
    if (fresh) return;
    const fetchFields = async () => {
      try {
        const settingsData = await SettingsService.getSettings();
        setCustomFields(settingsData.customFieldDefinitions?.customers || []);
        setRequiredFields(settingsData.customerRequiredFields || []);
      } catch (err) {
        console.error("Failed to load custom fields", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchFields();
  }, [fresh]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <OpticsLoader size="lg" />
      </div>
    );
  }

  return <CustomerFormInner initialData={initialData} customFields={customFields} requiredFields={requiredFields} />;
}
