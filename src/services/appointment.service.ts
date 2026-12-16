import { fetchClient } from "@/lib/api-client";

export type AppointmentStatus = "SCHEDULED" | "ARRIVED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

export const APPOINTMENT_STATUSES: { value: AppointmentStatus; label: string }[] = [
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "ARRIVED", label: "Arrived" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "NO_SHOW", label: "No show" },
];

export const APPOINTMENT_PURPOSES: { value: string; label: string }[] = [
  { value: "EYE_TEST", label: "Eye test" },
  { value: "CONTACT_LENS", label: "Contact lens fitting" },
  { value: "FOLLOW_UP", label: "Follow-up" },
  { value: "DELIVERY", label: "Delivery / collection" },
  { value: "OTHER", label: "Other" },
];

export interface ApiAppointment {
  id: string;
  appointmentNumber: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  scheduledAt: string;
  durationMinutes: number;
  purpose: string;
  doctorName?: string;
  doctorRegistrationNumber?: string;
  notes?: string;
  status: AppointmentStatus;
  /** The earlier time, when the visit was moved. */
  rescheduledFrom?: string | null;
  rescheduleCount?: number;
  editedAt?: string | null;
  prescriptionId?: string;
  createdAt: string;
}

export interface NewAppointmentInput {
  customerId?: string;
  customer?: { fullName: string; phone: string; gender?: string; age?: string | number };
  scheduledAt: string;
  durationMinutes?: number;
  purpose?: string;
  doctorName?: string;
  doctorRegistrationNumber?: string;
  notes?: string;
}

export interface PatientRow {
  key: string;
  /** Set when the person was saved as a patient, not only named on a prescription. */
  patientId: string | null;
  /** The customer themselves; edited from the customer profile. */
  self: boolean;
  customerId: string | null;
  customerName: string | null;
  patientName: string;
  phone: string;
  email: string;
  gender: string | null;
  createdAt: string;
  ageYears: number | null;
  dateOfBirth: string | null;
  prescriptionCount: number;
  firstVisit: string;
  lastVisit: string;
  lastPrescriptionId: string | null;
  lastPrescriptionNumber: string | null;
  lastDoctor: string | null;
}

export interface PatientInput {
  customerId: string;
  patientName: string;
  phone?: string;
  email?: string;
  gender?: string | null;
  dateOfBirth?: string | null;
  ageYears?: number | null;
}

export class AppointmentService {
  static async list(params: { date?: string; from?: string; to?: string; status?: string; customerId?: string; search?: string } = {}): Promise<ApiAppointment[]> {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    const query = qs.toString();
    const res = await fetchClient<{ success: boolean; data: ApiAppointment[] }>(`/appointments${query ? `?${query}` : ""}`);
    return res.data;
  }

  static async create(input: NewAppointmentInput): Promise<ApiAppointment> {
    const res = await fetchClient<{ success: boolean; data: ApiAppointment }>("/appointments", { method: "POST", data: input });
    return res.data;
  }

  static async update(id: string, patch: Partial<Pick<ApiAppointment, "status" | "scheduledAt" | "notes" | "purpose" | "doctorName" | "doctorRegistrationNumber" | "durationMinutes" | "prescriptionId">>): Promise<ApiAppointment> {
    const res = await fetchClient<{ success: boolean; data: ApiAppointment }>(`/appointments/${encodeURIComponent(id)}`, { method: "PUT", data: patch });
    return res.data;
  }

  static async remove(id: string): Promise<void> {
    await fetchClient(`/appointments/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  static async savePatient(input: PatientInput, originalName?: string): Promise<void> {
    await fetchClient("/prescriptions/patients", { method: originalName ? "PUT" : "POST", data: { ...input, originalName } });
  }

  static async removePatient(id: string): Promise<void> {
    await fetchClient(`/prescriptions/patients?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  static async patients(search?: string, customerId?: string): Promise<PatientRow[]> {
    const qs = new URLSearchParams();
    if (search) qs.set("search", search);
    if (customerId) qs.set("customerId", customerId);
    const query = qs.toString();
    const res = await fetchClient<{ success: boolean; data: PatientRow[] }>(`/prescriptions/patients${query ? `?${query}` : ""}`);
    return res.data;
  }
}
