import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import bcrypt from 'bcryptjs';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const role = searchParams.get('role');
    const isActiveParam = searchParams.get('isActive');
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit')) || 50));

    let users = await SanityStore.fetchAll('user');
    if (role && role !== 'all') {
      users = users.filter((u: any) => String(u.role || '').toUpperCase() === role.toUpperCase());
    }
    if (isActiveParam !== null && isActiveParam !== '' && isActiveParam !== 'all') {
      const wantActive = isActiveParam === 'true';
      users = users.filter((u: any) => (u.isActive ?? true) === wantActive);
    }
    if (search) {
      users = users.filter((u: any) =>
        [u.fullName, u.email, u.phone, u.role].some((v) => String(v || '').toLowerCase().includes(search))
      );
    }

    const totalRecords = users.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
    const paged = users.slice((page - 1) * limit, page * limit);
    const safeUsers = paged.map(({ passwordHash, ...u }: any) => u);

    return NextResponse.json({
      success: true,
      data: safeUsers,
      meta: { totalRecords, totalPages, currentPage: page, pageSize: limit },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    if (!body.email || !body.password) {
      return NextResponse.json({ success: false, message: 'Email and password are required' }, { status: 400 });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(body.password, salt);

    const newUser = await SanityStore.create('user', {
      fullName: body.fullName || body.name || 'Staff User',
      email: body.email,
      passwordHash,
      role: body.role || 'STAFF',
      isActive: body.isActive ?? true,
      ...(body.registrationNumber ? { registrationNumber: String(body.registrationNumber) } : {}),
    });

    const { passwordHash: _, ...safeUser } = newUser;
    return NextResponse.json({ success: true, data: safeUser });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
