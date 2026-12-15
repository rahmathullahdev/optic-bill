import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
import { findCustomerByPhone, phoneKey } from '@/lib/customers/duplicates';

export async function POST(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(auth)) return auth;

  const body = await req.json().catch(() => ({}));
  const rows = Array.isArray(body.rows) ? body.rows : Array.isArray(body.items) ? body.items : [];

  let created = 0;
  const errors: string[] = [];
  const seenInFile = new Set<string>();

  for (const r of rows) {
    try {
      const name = r.fullName || r.name;
      const key = phoneKey(r.phone);
      if (!name || key.length < 6) {
        errors.push(`${name || '(no name)'}: name and a valid mobile number are required`);
        continue;
      }
      // Skip duplicates both within the file and against existing customers.
      if (seenInFile.has(key) || (await findCustomerByPhone(r.phone))) {
        errors.push(`${name}: mobile ${r.phone} already exists, skipped`);
        continue;
      }
      seenInFile.add(key);

      await SanityStore.create('customer', {
        ...r,
        name,
        fullName: name,
        customerCode: r.customerCode || (await nextDocumentNumber('customer', 'CUST', 1000)),
        balance: Number(r.balance || 0),
        totalPurchases: Number(r.totalPurchases || 0),
      });
      created++;
    } catch (e: any) {
      errors.push(e.message);
    }
  }

  return NextResponse.json({ success: true, data: { created, failed: errors.length, errors } });
}
