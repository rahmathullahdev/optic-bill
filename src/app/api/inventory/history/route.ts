import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '10', 10));
    const search = searchParams.get('search');
    const movementType = searchParams.get('movementType');
    const sort = searchParams.get('sort') || 'newest';

    const filters: string[] = [];
    const params: Record<string, any> = {};

    if (movementType && movementType !== 'all') {
      filters.push(`movementType == $movementType`);
      params.movementType = movementType;
    }

    if (search) {
      filters.push(`(productName match $search || notes match $search)`);
      params.search = `*${search}*`;
    }

    const filterStr = filters.join(' && ');
    const movements = (await SanityStore.fetchAll('inventoryMovement', filterStr, params)) || [];

    // Sort
    movements.sort((a: any, b: any) => {
      const timeA = new Date(a.movementDate || a.createdAt || 0).getTime();
      const timeB = new Date(b.movementDate || b.createdAt || 0).getTime();
      return sort === 'oldest' ? timeA - timeB : timeB - timeA;
    });

    const totalRecords = movements.length;
    const totalPages = Math.ceil(totalRecords / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginated = movements.slice(startIndex, startIndex + limit);

    return NextResponse.json({
      success: true,
      data: paginated,
      meta: {
        totalRecords,
        totalPages,
        currentPage: page,
        pageSize: limit,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
