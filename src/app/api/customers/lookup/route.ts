import { NextResponse } from 'next/server';
import { sanityClient } from '@/lib/sanity/client';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { phoneKey } from '@/lib/customers/duplicates';

const MAX_RESULTS = 6;

/**
 * Customers for the mobile-number and name boxes on a sale or prescription:
 * `phone` matches when the last 10 digits of a customer's number contain the
 * digits typed, `name` when the full name contains the text (any case).
 * Only a light id/phone/name list is compared here, and at most six full
 * records go back, so the browser never has to load every customer.
 */
export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const phone = phoneKey(searchParams.get('phone'));
    const name = (searchParams.get('name') || '').trim().toLowerCase();
    if (phone.length < 3 && name.length < 2) {
      return NextResponse.json({ success: true, data: [] });
    }

    // GROQ cannot strip the spaces and +91 from a stored number, so the digits are compared here.
    const rows: { _id: string; phone?: string; fullName?: string }[] = await sanityClient.fetch(
      `*[_type == "customer"] | order(_createdAt desc) { _id, phone, fullName }`
    );
    const ids = rows
      .filter((r) => (phone.length >= 3 ? phoneKey(r.phone).includes(phone) : (r.fullName || '').toLowerCase().includes(name)))
      .slice(0, MAX_RESULTS)
      .map((r) => r._id);

    const docs = await SanityStore.fetchMany<{ id: string }>('customer', ids);
    const byId = new Map(docs.map((d) => [String(d.id), d]));
    const data = ids.map((id) => byId.get(id)).filter(Boolean);
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
