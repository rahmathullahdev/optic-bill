import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { LEDGER_TYPES } from '@/lib/accounts/groups';
import { ledgerProblem } from '@/lib/accounts/ledger-rules';
import { ledgerSchema, loadLedgers } from '@/lib/accounts/vouchers';

type Context = { params: Promise<{ id: string }> };

/** Where a ledger is already used: vouchers, purchase bills, payment methods, merges or a group. */
async function inUse(id: string): Promise<boolean> {
  const [vouchers, purchases, settings, merges, children] = await Promise.all([
    SanityStore.fetchAll<any>('voucher', '!defined(cancelledAt) && $id in lines[].ledgerId', { id }),
    SanityStore.fetchAll<any>('purchase', 'taxLedgerId == $id', { id }),
    SanityStore.fetchAll<any>('settings'),
    SanityStore.fetchAll<any>('ledgerMerge', '!defined(undoneAt) && (fromId == $id || toId == $id)', { id }),
    SanityStore.fetchAll<any>('ledgerAccount', '!defined(deletedAt) && parentId == $id', { id }),
  ]);
  return Boolean(vouchers.length || purchases.length || merges.length || children.length || Object.values(settings[0]?.methodLedgers || {}).includes(id));
}

export async function PUT(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const { id } = await params;
    const parsed = ledgerSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const ledgers = await loadLedgers();
    const before = ledgers.get(id);
    if (!before?.own) return NextResponse.json({ success: false, message: 'This ledger is kept by the system and cannot be changed' }, { status: 404 });
    const problem = ledgerProblem(parsed.data, ledgers, id)
      || ((before.type !== parsed.data.type || Boolean(before.isGroup) !== parsed.data.isGroup) && (await inUse(id)) ? `${before.name} is in use as ${LEDGER_TYPES[before.type].label}; its type cannot change` : null);
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 409 });
    return NextResponse.json({ success: true, data: await SanityStore.update('ledgerAccount', id, parsed.data) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: Context) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const { id } = await params;
    const ledger = (await loadLedgers()).get(id);
    if (!ledger?.own) return NextResponse.json({ success: false, message: 'This ledger is kept by the system and cannot be deleted' }, { status: 404 });
    if (await inUse(id)) return NextResponse.json({ success: false, message: `${ledger.name} is in use. Merge it into another ledger instead.` }, { status: 409 });
    await SanityStore.update('ledgerAccount', id, { deletedAt: new Date().toISOString(), deletedBy: auth.id });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
