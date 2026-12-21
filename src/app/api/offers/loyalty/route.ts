import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loyaltyRules, type LoyaltyBalances } from '@/lib/offers/loyalty';
import type { Patch } from '@sanity/client';

const whole = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
const bySchema = z.number().int().min(2, 'Divide by 2 or more').max(1000, 'Divide by 1000 or less');
const choiceSchema = z.discriminatedUnion('choice', [
  z.object({ choice: z.literal('KEPT') }),
  z.object({ choice: z.literal('DIVIDED'), by: bySchema }),
]);

/**
 * Each customer's balance now and after dividing it. Points earned under the
 * shop's own rules are left whole; only those from before are divided.
 */
async function balancesDividedBy(by: number) {
  const [customers, bills] = await Promise.all([
    SanityStore.fetchAllCached<any>('customer', 'loyaltyPoints > 0'),
    SanityStore.fetchAllCached<any>('invoice', 'loyaltyPointsEarned > 0 && status != "VOID"'),
  ]);
  const recent = new Map<string, number>();
  for (const b of bills) recent.set(String(b.customerId), (recent.get(String(b.customerId)) || 0) + whole(b.loyaltyPointsEarned));
  return customers.map((c) => {
    const now = Number(c.loyaltyPoints);
    const kept = Math.min(whole(now), recent.get(String(c.id)) || 0);
    return { id: String(c.id), now, then: kept + Math.floor((now - kept) / by) };
  });
}
const sum = (rows: { now: number; then: number }[], key: 'now' | 'then') => Math.round(rows.reduce((s, r) => s + r[key], 0));

/** The rules, what was decided about older balances, and the points customers hold. `by` previews dividing them. */
export async function GET(req: Request) {
  const guard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(guard)) return guard;
  try {
    const by = bySchema.safeParse(Number(new URL(req.url).searchParams.get('by') || 100));
    if (!by.success) return NextResponse.json({ success: false, message: by.error.issues[0].message }, { status: 400 });
    const [settings, rows] = await Promise.all([SanityStore.fetchAllCached<any>('settings'), balancesDividedBy(by.data)]);
    return NextResponse.json({ success: true, data: { rules: loyaltyRules(settings[0]), balances: settings[0]?.loyaltyBalances || null, customers: rows.length, points: sum(rows, 'now'), divided: sum(rows, 'then') } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Keeps the balances customers already have, or divides them, once. The old balance stays on the customer record. */
export async function POST(req: Request) {
  const guard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(guard)) return guard;
  try {
    const parsed = choiceSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0]?.message || 'Choose keep or divide' }, { status: 400 });
    const by = parsed.data.choice === 'DIVIDED' ? parsed.data.by : 1;
    const { data: [settings] } = await SanityStore.fetchPaged<any>('settings', 'true', {}, 'order(_createdAt desc)', '[0...1]', '{ "key": _id, "rev": _rev, loyaltyBalances }');
    if (!settings) return NextResponse.json({ success: false, message: 'Save the shop settings first' }, { status: 409 });
    if (settings.loyaltyBalances) return NextResponse.json({ success: false, message: 'This was already decided' }, { status: 409 });

    const rows = await balancesDividedBy(by);
    const now = new Date().toISOString();
    const balances: LoyaltyBalances = { choice: parsed.data.choice, by, at: now, byName: guard.fullName || guard.email, customers: rows.length, before: sum(rows, 'now'), after: by > 1 ? sum(rows, 'then') : sum(rows, 'now') };
    let tx = SanityStore.transaction().patch(settings.key, (p: Patch) => p.ifRevisionId(settings.rev).set({ loyaltyBalances: balances }));
    // Taken off rather than set, so a sale made at this moment keeps its points.
    if (by > 1) for (const r of rows) tx = tx.patch(r.id, (p: Patch) => p.set({ loyaltyPointsBeforeDividing: r.now }).dec({ loyaltyPoints: r.now - r.then }));
    await tx.commit();
    return NextResponse.json({ success: true, data: balances });
  } catch (error: any) {
    if (error?.statusCode === 409) return NextResponse.json({ success: false, message: 'The settings changed meanwhile. Reload the page and try again.' }, { status: 409 });
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
