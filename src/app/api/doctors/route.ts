import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export interface DoctorOption {
  /** Stable id: user id for staff, or "name:<name>" for referring doctors */
  id: string;
  name: string;
  source: 'staff' | 'history';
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
      SanityStore.fetchAll('user', 'role == "OPTOMETRIST" && isActive != false'),
      SanityStore.fetchAll('prescription', 'defined(doctorName) && doctorName != ""'),
    ]);

    const seen = new Set<string>();
    const doctors: DoctorOption[] = [];

    for (const u of users as any[]) {
      const name = String(u.fullName || u.name || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      doctors.push({ id: String(u.id), name, source: 'staff' });
    }

    for (const p of prescriptions as any[]) {
      const name = String(p.doctorName || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      doctors.push({ id: `name:${name}`, name, source: 'history' });
    }

    doctors.sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ success: true, data: doctors });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
