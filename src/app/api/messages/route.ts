import { NextResponse } from 'next/server';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { groqSlice, pagedMeta, parsePaging } from '@/lib/api/paging';
import { MESSAGE_EVENTS, MESSAGE_EVENT_KEYS } from '@/lib/messages/events';
import { emailConfigured, whatsAppConfigured } from '@/lib/messaging';
import { SanityStore } from '@/lib/sanity/db';

/** GET ?status&event&search&page&limit: messages made by the shop, newest first. The owner's own are for admins only. */
export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (isAuthResponse(auth)) return auth;
  try {
    const q = new URL(req.url).searchParams;
    const paging = parsePaging(q, 25);
    const search = (q.get('search') || '').trim().replace(/[*"\\]/g, '');
    const filters = [
      auth.role === 'ADMIN' ? '' : '!(event in $owner)',
      q.get('status') ? 'status == $status' : '',
      q.get('event') ? 'event == $event' : '',
      search ? '(name match $search || phone match $search || text match $search)' : '',
    ].filter(Boolean).join(' && ');
    const params = { owner: MESSAGE_EVENT_KEYS.filter((e) => MESSAGE_EVENTS[e].to === 'OWNER'), status: q.get('status') || '', event: q.get('event') || '', search: `*${search}*` };
    const { data, total } = await SanityStore.fetchPaged<any>('message', filters, params, 'order(createdAt desc)', groqSlice({ ...paging, enabled: true }));
    return NextResponse.json({ success: true, data, meta: pagedMeta(total, { ...paging, enabled: true }), channels: { whatsapp: whatsAppConfigured(), email: emailConfigured() } });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
