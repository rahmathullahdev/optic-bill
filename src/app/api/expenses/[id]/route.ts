import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { expenseFields, expenseSchema, type Expense } from '@/lib/expenses';

type Ctx = { params: Promise<{ id: string }> };

async function liveExpense(params: Ctx['params']) {
  const expense = await SanityStore.fetchOne<Expense>('expense', (await params).id);
  return expense && !expense.cancelledAt ? expense : null;
}
const notFound = () => NextResponse.json({ success: false, message: 'Expense not found' }, { status: 404 });

export async function PUT(req: Request, { params }: Ctx) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const expense = await liveExpense(params);
    if (!expense) return notFound();
    const parsed = expenseSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const updated = await SanityStore.update('expense', expense.id, { ...expenseFields(parsed.data), updatedBy: auth.id });
    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Removes an expense from the books. The voucher is kept, marked cancelled, so its number is never unexplained. */
export async function DELETE(req: Request, { params }: Ctx) {
  const auth = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(auth)) return auth;
  try {
    const expense = await liveExpense(params);
    if (!expense) return notFound();
    await SanityStore.update('expense', expense.id, { cancelledAt: new Date().toISOString(), cancelledBy: auth.id });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
