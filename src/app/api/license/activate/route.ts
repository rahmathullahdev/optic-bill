import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const token = String(body?.token || '').trim();
    if (token.length < 10) return NextResponse.json({ success: false, message: 'Invalid license token' }, { status: 400 });
    await SanityStore.create('licenseActivation', { tokenHash: Buffer.from(token).toString('base64').slice(0, 32), activatedAt: new Date().toISOString(), status: 'ACTIVE' });
    return NextResponse.json({ success: true, message: 'License activated successfully' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
