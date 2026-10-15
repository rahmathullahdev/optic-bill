import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const jobs = await SanityStore.fetchAll('labJob');
    return NextResponse.json({ success: true, data: jobs });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

import { nextDocumentNumber } from '@/lib/sanity/documentNumber';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const jobTicketNumber = await nextDocumentNumber('labjob', 'JOB', 1000);

    const newJob = await SanityStore.create('labJob', {
      jobTicketNumber,
      status: body.status || 'PENDING',
      ...body,
      createdBy: authGuard.id,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, data: newJob });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
