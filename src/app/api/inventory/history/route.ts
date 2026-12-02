import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) { const auth = await requireAuth(req); if (isAuthResponse(auth)) return auth; const movements = await SanityStore.fetchAll('inventoryMovement'); return NextResponse.json({ success: true, data: movements }); }
