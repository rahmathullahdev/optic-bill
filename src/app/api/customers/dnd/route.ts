import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { findCustomerByPhone, phoneKey } from '@/lib/customers/duplicates';
import { loadDndNumbers } from '@/lib/customers/dnd';

const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

/** Do-not-disturb list: customers with the flag, plus bare numbers added by hand. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const [customers, numbers] = await Promise.all([SanityStore.fetchAll<any>('customer', 'isDnd == true'), loadDndNumbers()]);
    const known = new Set(customers.map((c) => phoneKey(c.phone)));
    const data = [
      ...customers.map((c) => ({ key: `c-${c.id}`, customerId: c.id, name: c.fullName || c.name, phone: c.phone, addedAt: c.dndAt || null, addedBy: c.dndByName || null })),
      ...numbers.filter((n) => !known.has(phoneKey(n.phone))).map((n) => ({ key: `n-${n.id}`, customerId: null, name: null, phone: n.phone, addedAt: n.createdAt, addedBy: n.createdByName || null })),
    ].sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')));
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

/** Adds a number: flags the customer who owns it, or keeps the number for when they become one. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const phone = String((await req.json()).phone || '').trim();
    if (phoneKey(phone).length < 6) return fail('Enter a valid mobile number', 400);
    const by = auth.fullName || auth.email;
    const customer: any = await findCustomerByPhone(phone);
    if (customer?.isDnd || (!customer && (await loadDndNumbers()).some((n) => phoneKey(n.phone) === phoneKey(phone)))) return fail('This number is already on the list', 409);
    if (customer) await SanityStore.update('customer', customer.id, { isDnd: true, dndAt: new Date().toISOString(), dndByName: by });
    else await SanityStore.create('dndNumber', { phone, createdBy: auth.id, createdByName: by });
    return NextResponse.json({ success: true, data: { phone, customerName: customer ? customer.fullName || customer.name : null } }, { status: 201 });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}

/** Takes a number off the list. */
export async function DELETE(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(auth)) return auth;
  try {
    const key = phoneKey(new URL(req.url).searchParams.get('phone'));
    if (key.length < 6) return fail('Enter a valid mobile number', 400);
    const customer: any = await findCustomerByPhone(key);
    if (customer?.isDnd) await SanityStore.update('customer', customer.id, { isDnd: false, dndAt: null, dndByName: null });
    for (const n of (await loadDndNumbers()).filter((x) => phoneKey(x.phone) === key)) await SanityStore.delete(n.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
