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
  notes?: string;
  status: AppointmentStatus;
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
  notes?: string;
}

export interface PatientRow {
  key: string;
  customerId: string | null;
  customerName: string | null;
  patientName: string;
  phone: string;
  gender: string | null;
  ageYears: number | null;
  dateOfBirth: string | null;
  prescriptionCount: number;
  firstVisit: string;
  lastVisit: string;
  lastPrescriptionId: string;
  lastPrescriptionNumber: string | null;
  lastDoctor: string | null;
}

export class AppointmentService {
  static async list(params: { date?: string; from?: string; to?: string; status?: string; customerId?: string } = {}): Promise<ApiAppointment[]> {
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

  static async update(id: string, patch: Partial<Pick<ApiAppointment, "status" | "scheduledAt" | "notes" | "purpose" | "doctorName" | "durationMinutes" | "prescriptionId">>): Promise<ApiAppointment> {
    const res = await fetchClient<{ success: boolean; data: ApiAppointment }>(`/appointments/${encodeURIComponent(id)}`, { method: "PUT", data: patch });
    return res.data;
  }

  static async remove(id: string): Promise<void> {
    await fetchClient(`/appointments/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  static async patients(search?: string): Promise<PatientRow[]> {
    const res = await fetchClient<{ success: boolean; data: PatientRow[] }>(`/prescriptions/patients${search ? `?search=${encodeURIComponent(search)}` : ""}`);
    return res.data;
  }
}
