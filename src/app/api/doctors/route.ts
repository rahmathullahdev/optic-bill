import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export interface DoctorOption {
  /** Stable id: user id for staff, or "name:<name>" for referring doctors */
  id: string;
  name: string;
  source: 'staff' | 'history';
  /** From the staff record, else the latest prescription that carried one. */
  registrationNumber?: string | null;
}

/**
 * Doctors available for the prescription form, for any signed-in user
 * (the /users endpoint is admin-only, but cashiers and optometrists also
 * write prescriptions).
 *
 *   - staff:   active users with the OPTOMETRIST role
 *   - history: every distinct doctor name already used on a prescription,
 *              so referring / visiting doctors typed once stay selectable
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const [users, prescriptions] = await Promise.all([
      SanityStore.fetchAllCached('user', 'role == "OPTOMETRIST" && isActive != false'),
      SanityStore.fetchAllCached('prescription', 'defined(doctorName) && doctorName != ""'),
    ]);

    const regNumbers = new Map<string, string>();
    for (const p of [...(prescriptions as any[])].sort((a, b) => String(a.prescriptionDate || a.createdAt || '').localeCompare(String(b.prescriptionDate || b.createdAt || '')))) {
      if (p.doctorRegistrationNumber) regNumbers.set(String(p.doctorName).trim().toLowerCase(), String(p.doctorRegistrationNumber));
    }
    const regOf = (name: string, own?: string) => own || regNumbers.get(name.toLowerCase()) || null;

    const seen = new Set<string>();
    const doctors: DoctorOption[] = [];

    for (const u of users as any[]) {
      const name = String(u.fullName || u.name || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      doctors.push({ id: String(u.id), name, source: 'staff', registrationNumber: regOf(name, u.registrationNumber) });
    }

    for (const p of prescriptions as any[]) {
      const name = String(p.doctorName || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      doctors.push({ id: `name:${name}`, name, source: 'history', registrationNumber: regOf(name) });
    }

    doctors.sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ success: true, data: doctors });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
