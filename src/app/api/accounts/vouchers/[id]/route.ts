import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { loadLedgers, voucherDate, voucherProblem, voucherSchema } from '@/lib/accounts/vouchers';

type Context = { params: Promise<{ id: string }> };
const missing = () => NextResponse.json({ success: false, message: 'Voucher not found' }, { status: 404 });

export async function PUT(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const before = await SanityStore.fetchOne<any>('voucher', (await params).id);
    if (!before || before.cancelledAt) return missing();
    const parsed = voucherSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const problem = voucherProblem(parsed.data, await loadLedgers());
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 400 });
    return NextResponse.json({ success: true, data: await SanityStore.update('voucher', before.id, { ...parsed.data, date: voucherDate(parsed.data.date), updatedBy: auth.id }) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Cancels a voucher: it leaves the books but the record stays. */
export async function DELETE(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const before = await SanityStore.fetchOne<any>('voucher', (await params).id);
    if (!before || before.cancelledAt) return missing();
    await SanityStore.update('voucher', before.id, { cancelledAt: new Date().toISOString(), cancelledBy: auth.id });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
