import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req, ['ADMIN']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();

    if (!body.categoryId || !body.name || !body.label) {
      return NextResponse.json(
        { success: false, message: 'categoryId, name, and label are required' },
        { status: 400 }
      );
    }

    const newAttr = await SanityStore.create('productAttribute', {
      categoryId: String(body.categoryId),
      name: body.name,
      label: body.label,
      inputType: body.inputType || 'SELECT',
      isRequired: Boolean(body.isRequired),
      displayOrder: Number(body.displayOrder) || 0,
      options: [],
    });

    return NextResponse.json({ success: true, data: newAttr }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
