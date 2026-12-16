import { Prescription } from "./prescription";

export interface ApiCustomer {
  id: string;
  fullName: string;
  phone: string;
  /** Second number; searched, but the main number stays the unique one. */
  phone2?: string | null;
  city?: string | null;
  customerCode?: string | null;
  customerCategory?: string | null;
  email: string | null;
  gender: string | null;
  address: string | null;
  notes: string | null;
  customFields: Record<string, any>;
  dateOfBirth?: string | null;
  anniversaryDate?: string | null;
  isDnd: boolean;
  /** Set by the automatic birthday offer. */
  birthdayOfferYear?: number | null;
  birthdayCouponId?: string | null;
  birthdayCouponCode?: string | null;
  birthdayCouponValidUntil?: string | null;
  labels: string[];
  loyaltyPoints: number;
  referredBy?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  prescriptionCount?: number;
  latestPrescription?: Prescription | null;
  prescriptionHistory?: any[];
  invoices?: any[];
}

export interface CustomField {
  id: string;
  name: string;
  type: "TEXT" | "number" | "dropdown" | "checkbox" | "textarea";
  options?: string[];
  required?: boolean;
}

export interface Customer {
  id: string | number;
  fullName: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  stats?: {
    totalPurchases: number;
    lastPurchaseDate?: string;
    totalSpent: number;
  };
  customFields?: Record<string, any>;
}

