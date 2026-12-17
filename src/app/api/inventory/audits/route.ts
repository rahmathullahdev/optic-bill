import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { branchFilter, branchTag, requestBranch } from '@/lib/branches';
import { auditFields, auditSchema } from '@/lib/inventory/stock-audit';

/** The latest stock counts of the branch being worked in, saved ones first. The counted lines are left out. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const { filter, params } = branchFilter(await requestBranch(req));
    const { data } = await SanityStore.fetchPaged('stockAudit', filter, params, 'order(status desc, _updatedAt desc)', '[0...50]', '{ ..., "lines": null }');
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/** Saves a count to carry on later, or with `post` records it as finished. */
export async function POST(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const parsed = auditSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return NextResponse.json({ success: false, message: parsed.error.issues[0].message }, { status: 400 });
    const { branch } = await requestBranch(req);
    const auditNumber = await nextDocumentNumber('stock-audit', 'SA', 1000);
    return NextResponse.json({ success: true, data: await SanityStore.create('stockAudit', { auditNumber, ...branchTag(branch), ...auditFields(parsed.data, auth) }) });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
