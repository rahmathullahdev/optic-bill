import type { Wearing } from "@/lib/prescriptions/wearing";
import { fetchClient } from "@/lib/api-client";
import type { LabJobStatus } from "@/lib/lab-jobs/status";
import type { RxEye, RxPowerSnapshot } from "@/lib/prescriptions/power";

export interface ApiLabJob {
  id: string;
  jobTicketNumber?: string;
  jobTitle?: string;
  status: LabJobStatus | string;
  invoiceId?: string;
  invoiceNumber?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  productId?: string;
  productName?: string;
  quantity?: number;
  vendorId?: string;
  vendor?: { id: string; name: string } | null;
  invoice?: {
    id: string;
    invoiceNumber?: string;
    createdAt?: string;
    deliveryDate?: string | null;
    deliveryStatus?: string | null;
    /** ORDER until the sale is confirmed. */
    saleStage?: string | null;
    grandTotal?: number;
    balanceAmount?: number;
    customer?: { name?: string; phone?: string | null };
  } | null;
  prescriptionId?: string;
  prescriptionNumber?: string | null;
  rxEyes?: RxEye[];
  rxPower?: RxPowerSnapshot | null;
  wearing?: Wearing | null;
  expectedDate?: string | null;
  sentToLabDate?: string | null;
  readyDate?: string | null;
  deliveredDate?: string | null;
  reminderCount?: number;
  lastReminderAt?: string | null;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface LabJobListParams {
  status?: string;
  search?: string;
  invoiceId?: string;
  customerId?: string;
  expectedFrom?: string;
  expectedTo?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export class LabJobService {
  static async getLabJobs(params: LabJobListParams = {}): Promise<{ data: ApiLabJob[]; total: number }> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === "" || value === "all") continue;
      query.set(key, String(value));
    }
    const qs = query.toString();
    const res = await fetchClient<{ success: boolean; data: ApiLabJob[]; total?: number }>(`/lab-jobs${qs ? `?${qs}` : ""}`);
    return { data: res.data || [], total: res.total ?? (res.data || []).length };
  }

  static async getLabJob(id: string): Promise<ApiLabJob> {
    const res = await fetchClient<{ success: boolean; data: ApiLabJob }>(`/lab-jobs/${encodeURIComponent(id)}`);
    return res.data;
  }

  static async createLabJob(payload: Record<string, unknown>): Promise<ApiLabJob> {
    const res = await fetchClient<{ success: boolean; data: ApiLabJob }>("/lab-jobs", { method: "POST", data: payload });
    return res.data;
  }

  static async updateLabJob(id: string, payload: Partial<ApiLabJob>): Promise<ApiLabJob> {
    const res = await fetchClient<{ success: boolean; data: ApiLabJob }>(`/lab-jobs/${encodeURIComponent(id)}`, { method: "PATCH", data: payload });
    return res.data;
  }

  static async setStatus(id: string, status: LabJobStatus): Promise<ApiLabJob> {
    return LabJobService.updateLabJob(id, { status });
  }

  /** Records that an "order ready" message was sent to the customer. */
  static async recordReminder(id: string): Promise<{ reminderCount: number; lastReminderAt: string }> {
    const res = await fetchClient<{ success: boolean; data: { reminderCount: number; lastReminderAt: string } }>(`/lab-jobs/${encodeURIComponent(id)}/reminder`, { method: "POST", data: {} });
    return res.data;
  }

  /** Saves the frame fitting measurements of a sold lens; updates the invoice line as well. */
  static async saveWearing(id: string, wearing: Wearing | null): Promise<void> {
    await fetchClient(`/lab-jobs/${encodeURIComponent(id)}/wearing`, { method: "POST", data: { wearing } });
  }

  /** Changes the prescription a sold lens is made to; updates the invoice line as well. */
  static async changePrescription(id: string, payload: { prescriptionId: string; eyes: RxEye[] }): Promise<ApiLabJob> {
    const res = await fetchClient<{ success: boolean; data: ApiLabJob }>(`/lab-jobs/${encodeURIComponent(id)}/prescription`, { method: "POST", data: payload });
    return res.data;
  }
}
