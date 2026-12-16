import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { canMerge, natureOf } from '@/lib/accounts/groups';
import { loadLedgers } from '@/lib/accounts/vouchers';

/** POST { fromId, toId }: shows everything in one ledger under another from now on. Nothing is rewritten, so it can be undone. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const body = await req.json().catch(() => ({}));
    const ledgers = await loadLedgers();
    const from = ledgers.get(String(body.fromId)), to = ledgers.get(String(body.toId));
    const problem = !from || !to ? 'Choose both ledgers'
      : from.id === to.id ? 'Choose two different ledgers'
      : !canMerge(from) ? `${from.name} cannot be merged`
      : to.isGroup || to.mergedInto ? `${to.name} cannot take other ledgers`
      : ['DEBTOR', 'CREDITOR', 'STOCK'].includes(to.type) || natureOf(from) !== natureOf(to) ? `${from.name} and ${to.name} are of different kinds`
      : null;
    if (problem) return NextResponse.json({ success: false, message: problem }, { status: 409 });
    const merge = await SanityStore.create('ledgerMerge', { fromId: from!.id, toId: to!.id, createdBy: auth.id });
    return NextResponse.json({ success: true, data: merge });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** DELETE ?fromId=: separates a merged ledger again. */
export async function DELETE(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const rows = await SanityStore.fetchAll<any>('ledgerMerge', '!defined(undoneAt) && fromId == $id', { id: new URL(req.url).searchParams.get('fromId') || '' });
    if (!rows.length) return NextResponse.json({ success: false, message: 'This ledger is not merged' }, { status: 404 });
    for (const m of rows) await SanityStore.update('ledgerMerge', m.id, { undoneAt: new Date().toISOString(), undoneBy: auth.id });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
