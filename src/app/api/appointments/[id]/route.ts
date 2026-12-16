import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

const STATUSES = ['SCHEDULED', 'ARRIVED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];

/** Reschedules, re-notes or changes the status of an appointment. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const appointment: any = await SanityStore.fetchOne('appointment', id);
    if (!appointment) return NextResponse.json({ success: false, message: 'Appointment not found' }, { status: 404 });

    const body = await req.json();
    const patch: Record<string, any> = {};
    if (body.status !== undefined) {
      const status = String(body.status).toUpperCase();
      if (!STATUSES.includes(status)) return NextResponse.json({ success: false, message: 'Invalid status' }, { status: 400 });
      patch.status = status;
      if (status === 'ARRIVED') patch.arrivedAt = new Date().toISOString();
      if (status === 'COMPLETED') patch.completedAt = new Date().toISOString();
    }
    if (body.scheduledAt !== undefined) {
      const d = new Date(body.scheduledAt);
      if (Number.isNaN(d.getTime())) return NextResponse.json({ success: false, message: 'Invalid date' }, { status: 400 });
      const next = d.toISOString();
      if (next !== appointment.scheduledAt) {
        patch.scheduledAt = next;
        patch.rescheduledFrom = appointment.scheduledAt;
        patch.rescheduleCount = (Number(appointment.rescheduleCount) || 0) + 1;
        // A missed or cancelled visit given a new time is booked again.
        if (body.status === undefined && ['CANCELLED', 'NO_SHOW'].includes(appointment.status)) patch.status = 'SCHEDULED';
      }
    }
    if (body.notes !== undefined) patch.notes = String(body.notes);
    if (body.purpose !== undefined) patch.purpose = String(body.purpose);
    if (body.doctorName !== undefined) patch.doctorName = String(body.doctorName);
    if (body.doctorRegistrationNumber !== undefined) patch.doctorRegistrationNumber = String(body.doctorRegistrationNumber);
    if (['notes', 'purpose', 'doctorName'].some((k) => patch[k] !== undefined && patch[k] !== (appointment[k] || ''))) patch.editedAt = new Date().toISOString();
    if (body.durationMinutes !== undefined) patch.durationMinutes = Number(body.durationMinutes) || 20;
    if (body.prescriptionId !== undefined) patch.prescriptionId = String(body.prescriptionId);

    const updated = await SanityStore.update('appointment', appointment.id, patch);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const appointment: any = await SanityStore.fetchOne('appointment', id);
    if (!appointment) return NextResponse.json({ success: false, message: 'Appointment not found' }, { status: 404 });
    await SanityStore.delete(appointment.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
