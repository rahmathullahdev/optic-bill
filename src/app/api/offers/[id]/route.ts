import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { cleanOfferBody } from '@/lib/offers/validate';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const offer = await SanityStore.fetchOne('offer', id);
    if (!offer) {
      return NextResponse.json({ success: false, message: 'Offer not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: offer });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const raw = await req.json();
    const existing = await SanityStore.fetchOne('offer', id);
    if (!existing) return NextResponse.json({ success: false, message: 'Offer not found' }, { status: 404 });
    let body;
    try { body = cleanOfferBody(raw, existing); } catch (e: any) { return NextResponse.json({ success: false, message: e.message }, { status: 400 }); }
    if (body.code) {
      const clash = await SanityStore.findWhere('offer', 'code == $code && _id != $id', { code: body.code, id: existing.id });
      if (clash) return NextResponse.json({ success: false, message: `Code ${body.code} is already used by "${clash.name}"` }, { status: 409 });
    }
    const updated = await SanityStore.update('offer', existing.id, body);
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    await SanityStore.delete(id);
    return NextResponse.json({ success: true, message: 'Offer deleted' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
