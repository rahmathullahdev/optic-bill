import { messageWelcome } from '@/lib/messages/send';
import { NextResponse } from 'next/server';
import { sanityClient } from '@/lib/sanity/client';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { isDndNumber } from '@/lib/customers/dnd';

/** Digits only: "+91 98765-43210" -> "919876543210". */
export function phoneDigits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

/**
 * Key used to decide whether two mobile numbers are "the same".
 * Keeps the last 10 digits so "+91 98765 43210", "09876543210" and
 * "9876543210" all collide, which is what a shop counter expects.
 */
export function phoneKey(value: unknown): string {
  const digits = phoneDigits(value);
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * Finds the customer that already uses this mobile number, or null.
 * GROQ cannot normalise digits, so the (small) id+phone projection is
 * compared in JS. `excludeId` lets an update skip the record being edited.
 */
export async function findCustomerByPhone(phone: unknown, excludeId?: string) {
  const key = phoneKey(phone);
  if (key.length < 6) return null;

  const rows: { _id: string; phone?: string }[] = await sanityClient.fetch(
    `*[_type == "customer" && defined(phone)]{ _id, phone }`
  );
  const hit = rows.find((r) => r._id !== excludeId && phoneKey(r.phone) === key);
  return hit ? SanityStore.fetchOne('customer', hit._id) : null;
}

/** 409 response that carries the existing record so the client can select it. */
export function duplicatePhoneResponse(existing: any) {
  const who = [existing?.fullName || existing?.name, existing?.customerCode ? `(${existing.customerCode})` : '']
    .filter(Boolean)
    .join(' ');
  return NextResponse.json(
    {
      success: false,
      code: 'DUPLICATE_PHONE',
      message: `A customer with this mobile number already exists: ${who}`,
      data: existing,
    },
    { status: 409 }
  );
}

export interface InlineCustomerInput {
  fullName?: string;
  name?: string;
  phone?: string;
  email?: string;
  gender?: string;
  dateOfBirth?: string;
  /** Age in years when no date of birth is known; stored with the date it was recorded. */
  age?: string | number;
  address?: string;
  notes?: string;
}

const ageYears = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 120 ? Math.floor(n) : undefined;
};

/**
 * Walk-in flow used by prescriptions and sales: the operator types a mobile
 * number and a name on the transaction form. If the number is already known
 * the existing customer is reused (and missing details are filled in);
 * otherwise a customer record is created. Never produces a duplicate.
 */
export async function findOrCreateCustomer(input: InlineCustomerInput, createdBy?: string) {
  const { phone } = walkInNameAndPhone(input);

  const existing = await findCustomerByPhone(phone);
  if (existing) {
    const patch = backfillPatch(existing, input);
    const customer = Object.keys(patch).length ? await SanityStore.update(existing.id, patch) : existing;
    return { customer, created: false as const };
  }

  const [customerCode, isDnd] = await Promise.all([nextDocumentNumber('customer', 'CUST', 1000), isDndNumber(phone)]);
  const customer = await SanityStore.create('customer', { ...customerDraft(input, createdBy, isDnd), customerCode });
  messageWelcome(customer);
  return { customer, created: true as const };
}

/** The name and mobile number typed on a form, or an error when either is unusable. */
export function walkInNameAndPhone(input: InlineCustomerInput): { fullName: string; phone: string } {
  const fullName = String(input.fullName || input.name || '').trim();
  const phone = String(input.phone || '').trim();
  if (!fullName || phoneKey(phone).length < 6) {
    throw new Error('Customer name and a valid mobile number are required');
  }
  return { fullName, phone };
}

/** Details the existing record is missing, taken from the form; nothing already there is overwritten. */
export function backfillPatch(existing: any, input: InlineCustomerInput): Record<string, any> {
  const patch: Record<string, any> = {};
  if (!existing.gender && input.gender) patch.gender = input.gender;
  if (!existing.dateOfBirth && input.dateOfBirth) patch.dateOfBirth = input.dateOfBirth;
  if (!existing.email && input.email) patch.email = input.email;
  if (!existing.address && input.address) patch.address = input.address;
  const age = ageYears(input.age);
  if (!existing.dateOfBirth && existing.ageYears == null && age != null) {
    patch.ageYears = age;
    patch.ageRecordedAt = new Date().toISOString();
  }
  return patch;
}

/**
 * A new customer's fields, without the customer code (the caller allocates one, so a sale can
 * create the customer inside its own transaction). `messageWelcome` is the caller's to send.
 */
export function customerDraft(input: InlineCustomerInput, createdBy?: string, isDnd = false): Record<string, any> {
  const { fullName, phone } = walkInNameAndPhone(input);
  return {
    name: fullName,
    fullName,
    phone,
    email: input.email || undefined,
    gender: input.gender || undefined,
    dateOfBirth: input.dateOfBirth || undefined,
    ageYears: input.dateOfBirth ? undefined : ageYears(input.age),
    ageRecordedAt: input.dateOfBirth || ageYears(input.age) == null ? undefined : new Date().toISOString(),
    address: input.address || undefined,
    notes: input.notes || undefined,
    balance: 0,
    totalPurchases: 0,
    loyaltyPoints: 0,
    labels: [],
    isDnd,
    isActive: true,
    createdBy,
  };
}
