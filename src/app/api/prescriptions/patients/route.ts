import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

const nameKey = (v: unknown) => String(v || '').trim().toLowerCase();
const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

const patientSchema = z.object({
  customerId: z.string().trim().min(1, 'Choose the customer this patient belongs to'),
  patientName: z.string().trim().min(2, 'Enter the patient name').max(120),
  phone: z.string().trim().max(20).nullish(),
  email: z.string().trim().email('Invalid email').or(z.literal('')).nullish(),
  gender: z.string().trim().max(20).nullish(),
  dateOfBirth: z.string().nullish(),
  ageYears: z.coerce.number().int().min(0).max(120).nullish(),
});

/** The fields kept on a saved patient record. */
const patientFields = (v: z.infer<typeof patientSchema>) => ({
  patientName: v.patientName, phone: v.phone || '', email: v.email || '', gender: v.gender || null,
  dateOfBirth: v.dateOfBirth || null, ageYears: v.dateOfBirth ? null : v.ageYears ?? null,
});

const isSelf = (customer: any, name: string) => nameKey(customer?.fullName || customer?.name) === nameKey(name);

/**
 * Patient database: people saved as patients plus everyone named on a
 * prescription, grouped by customer + patient name, with visit count and the
 * latest prescription. `self` rows are the customer themselves.
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const forCustomer = searchParams.get('customerId');

    const [prescriptions, customers, saved] = await Promise.all([
      SanityStore.fetchAllCached('prescription'),
      SanityStore.fetchAllCached('customer'),
      SanityStore.fetchAllCached('patient'),
    ]);
    const customerById = new Map<string, any>();
    for (const c of customers) {
      customerById.set(String(c.id), c);
      if (c.customerCode) customerById.set(String(c.customerCode), c);
    }

    const rows = new Map<string, any>();
    const keyOf = (customerId: unknown, name: unknown) => `${customerId || ''}|${nameKey(name)}`;
    for (const p of saved as any[]) {
      const customer = customerById.get(String(p.customerId));
      const key = keyOf(p.customerId, p.patientName);
      rows.set(key, {
        key, patientId: p.id, self: false, customerId: p.customerId,
        customerName: customer?.fullName || customer?.name || null, patientName: p.patientName,
        phone: p.phone || customer?.phone || '', email: p.email || '', gender: p.gender || null,
        ageYears: p.ageYears ?? null, dateOfBirth: p.dateOfBirth || null, createdAt: p.createdAt,
        prescriptionCount: 0, firstVisit: '', lastVisit: '', lastPrescriptionId: null, lastPrescriptionNumber: null, lastDoctor: null,
      });
    }
    for (const rx of prescriptions as any[]) {
      const customer = rx.customerId ? customerById.get(String(rx.customerId)) : null;
      const customerId = customer ? String(customer.id) : rx.customerId || null;
      const own = customer?.fullName || customer?.name;
      // Without the family flag the prescription is the customer's, even if they were renamed since.
      const self = !rx.isForFamilyMember || isSelf(customer, rx.patientName);
      const patientName = (self ? own || rx.patientName : rx.patientName) || 'Unknown';
      const key = keyOf(customerId, patientName);
      const date = rx.prescriptionDate || rx.createdAt || '';
      const row = rows.get(key) || {
        key, patientId: null, self, customerId,
        customerName: customer?.fullName || customer?.name || null,
        patientName, phone: '', email: '', gender: null, ageYears: null, dateOfBirth: null,
        createdAt: rx.createdAt || date, prescriptionCount: 0, firstVisit: '', lastVisit: '',
      };
      row.prescriptionCount += 1;
      if (rx.createdAt && rx.createdAt < row.createdAt) row.createdAt = rx.createdAt;
      if (date && (!row.firstVisit || date < row.firstVisit)) row.firstVisit = date;
      if (!row.lastPrescriptionId || date >= row.lastVisit) {
        row.lastVisit = date;
        row.lastPrescriptionId = rx.id;
        row.lastPrescriptionNumber = rx.prescriptionNumber || null;
        row.lastDoctor = rx.doctorName || null;
        // A saved record is the last word; otherwise the latest prescription is.
        if (!row.patientId) {
          const account = self ? customer : null;
          row.phone = (self ? customer?.phone : rx.patientMobile) || customer?.phone || rx.patientMobile || '';
          row.email = account?.email || rx.patientEmail || '';
          row.gender = account?.gender || rx.patientGender || null;
          row.ageYears = account?.ageYears ?? (rx.patientAge ? Number(rx.patientAge) : null);
          row.dateOfBirth = account?.dateOfBirth || rx.patientDob || null;
        }
      }
      rows.set(key, row);
    }

    let data = Array.from(rows.values());
    if (forCustomer) data = data.filter((r) => String(r.customerId) === forCustomer);
    if (search) {
      data = data.filter((r) => [r.patientName, r.customerName, r.phone, r.email, r.lastPrescriptionNumber].some((v) => String(v || '').toLowerCase().includes(search)));
    }
    data.sort((a, b) => String(b.lastVisit || b.createdAt).localeCompare(String(a.lastVisit || a.createdAt)));

    return NextResponse.json({ success: true, data, meta: { total: data.length } });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

/** Saves a patient under a customer before they have any prescription. */
export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const parsed = patientSchema.safeParse(await req.json());
    if (!parsed.success) return fail(parsed.error.issues[0].message, 400);
    const customer: any = await SanityStore.fetchOne('customer', parsed.data.customerId);
    if (!customer) return fail('Customer not found', 404);
    if (isSelf(customer, parsed.data.patientName)) return fail('This is the customer themselves. Add other people as patients.', 409);
    const siblings = await SanityStore.fetchAll<any>('patient', 'customerId == $id', { id: String(customer.id) });
    if (siblings.some((p) => nameKey(p.patientName) === nameKey(parsed.data.patientName))) return fail('This patient is already saved for this customer', 409);
    const patient = await SanityStore.create('patient', {
      customerId: String(customer.id), ...patientFields(parsed.data), createdBy: authGuard.id, createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ success: true, data: patient }, { status: 201 });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

/**
 * Corrects a patient's details. Their prescriptions carry a copy of the name
 * and age, so those copies are corrected with it and the history stays one person.
 */
export async function PUT(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const parsed = patientSchema.safeParse(body);
    if (!parsed.success) return fail(parsed.error.issues[0].message, 400);
    const customer: any = await SanityStore.fetchOne('customer', parsed.data.customerId);
    if (!customer) return fail('Customer not found', 404);
    const customerId = String(customer.id);
    const oldKey = nameKey(body.originalName);
    const newKey = nameKey(parsed.data.patientName);
    if (!oldKey) return fail('Say which patient to change', 400);
    if (isSelf(customer, body.originalName)) return fail('Change the customer\'s own details from their profile', 409);
    if (isSelf(customer, parsed.data.patientName)) return fail('That is the customer\'s own name', 409);

    const [saved, prescriptions] = await Promise.all([
      SanityStore.fetchAll<any>('patient', 'customerId == $id', { id: customerId }),
      SanityStore.fetchAll<any>('prescription', 'customerId in $ids', { ids: [customerId, customer.customerCode].filter(Boolean).map(String) }),
    ]);
    if (newKey !== oldKey && [...saved, ...prescriptions].some((p) => nameKey(p.patientName) === newKey)) {
      return fail('Another patient of this customer already has that name', 409);
    }
    const record = saved.find((p) => nameKey(p.patientName) === oldKey);
    const theirs = prescriptions.filter((p) => p.isForFamilyMember && nameKey(p.patientName) === oldKey);
    if (!record && !theirs.length) return fail('Patient not found', 404);

    const fields = patientFields(parsed.data);
    const now = new Date().toISOString();
    const tx = SanityStore.transaction();
    if (record) tx.patch(String(record._id || record.id), (p: any) => p.set({ ...fields, updatedAt: now }));
    else tx.create(SanityStore.newDoc('patient', { customerId, ...fields, createdBy: authGuard.id, createdAt: now }));
    for (const rx of theirs) {
      tx.patch(String(rx._id || rx.id), (p: any) => p.set({
        patientName: fields.patientName, patientMobile: fields.phone || customer.phone || '', patientEmail: fields.email,
        patientDob: fields.dateOfBirth, patientGender: fields.gender,
        ...(fields.ageYears != null ? { patientAge: String(fields.ageYears) } : {}),
        isForFamilyMember: true, updatedAt: now,
      }));
    }
    await tx.commit();
    return NextResponse.json({ success: true, data: { ...fields, customerId }, meta: { prescriptionsUpdated: theirs.length } });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

/** Removes a saved patient who has no prescriptions; with history they must stay. */
export async function DELETE(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const id = new URL(req.url).searchParams.get('id') || '';
    const patient: any = id ? await SanityStore.fetchOne('patient', id) : null;
    if (!patient) return fail('Patient not found', 404);
    const customer: any = await SanityStore.fetchOne('customer', String(patient.customerId));
    const prescriptions = await SanityStore.fetchAll<any>('prescription', 'customerId in $ids', { ids: [patient.customerId, customer?.customerCode].filter(Boolean).map(String) });
    if (prescriptions.some((p) => nameKey(p.patientName) === nameKey(patient.patientName))) {
      return fail('This patient has prescriptions on record. Delete those first.', 409);
    }
    await SanityStore.delete(patient.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
