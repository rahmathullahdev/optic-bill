import { randomInt } from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { cleanOfferBody } from '@/lib/offers/validate';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomPart = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

const bulkSchema = z.object({
  name: z.string().trim().min(2, 'Give the coupons a name').max(80),
  prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{0,10}$/, 'Prefix: up to 10 letters or numbers').default(''),
  type: z.enum(['PERCENTAGE', 'FLAT_AMOUNT']),
  value: z.number().positive('Enter the discount value'),
  minOrderValue: z.number().int().min(0).default(0),
  startDate: z.string().nullish(),
  endDate: z.string().nullish(),
  audience: z.enum(['ANYONE', 'CUSTOMERS', 'CATEGORY', 'ALL']),
  /** ANYONE: how many codes to make. */
  count: z.number().int().min(1).max(500).optional(),
  customerIds: z.array(z.string()).max(500).optional(),
  category: z.string().optional(),
});

/** Makes many single-use coupon codes at once: a batch for anyone, or one tied to each customer. */
export async function POST(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(auth)) return auth;
  const fail = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });

  try {
    const parsed = bulkSchema.safeParse(await req.json());
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    const { audience, count, customerIds, category, prefix, ...rule } = parsed.data;

    let people: any[] = [];
    if (audience === 'CUSTOMERS') people = customerIds?.length ? await SanityStore.fetchMany<any>('customer', customerIds) : [];
    if (audience === 'ALL') people = await SanityStore.fetchAll<any>('customer', 'isActive != false');
    if (audience === 'CATEGORY') people = category ? await SanityStore.fetchAll<any>('customer', 'isActive != false && customerCategory == $category', { category }) : [];
    const targets = audience === 'ANYONE' ? Array.from({ length: count || 1 }, () => null) : people.filter((c) => c?.phone);
    if (!targets.length) return fail('No customers match. Choose customers with a mobile number.');
    if (targets.length > 500) return fail(`That is ${targets.length} customers. Make at most 500 coupons at a time; narrow it by category.`);

    const used = new Set((await SanityStore.fetchAll<any>('offer', 'defined(code)')).map((o) => String(o.code)));
    const docs = targets.map((customer) => {
      let code = '';
      do code = prefix ? `${prefix}-${randomPart()}` : `${randomPart()}${randomPart().slice(0, 2)}`; while (used.has(code));
      used.add(code);
      const body = cleanOfferBody({ ...rule, kind: 'COUPON', code, maxUses: 1, customerPhone: customer?.phone || null });
      return SanityStore.newDoc('offer', { ...body, usedCount: 0, source: 'BULK', customerId: customer?.id || null, createdBy: auth.id });
    });
    for (let i = 0; i < docs.length; i += 100) {
      const tx = SanityStore.transaction();
      docs.slice(i, i + 100).forEach((d) => tx.create(d));
      await tx.commit();
    }
    return NextResponse.json({ success: true, data: { created: docs.length, codes: docs.slice(0, 5).map((d) => d.code) } }, { status: 201 });
  } catch (error: any) {
    return fail(error.message, 500);
  }
}
