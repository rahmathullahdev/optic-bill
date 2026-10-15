import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authGuard = await requireAuth(req, ['ADMIN', 'OPTOMETRIST']);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { id } = await params;
    const body = await req.json();

    if (!body.value || typeof body.value !== 'string' || !body.value.trim()) {
      return NextResponse.json(
        { success: false, message: 'Option value is required' },
        { status: 400 }
      );
    }

    const attr: any = await SanityStore.fetchOne('productAttribute', id);
    if (!attr) {
      return NextResponse.json(
        { success: false, message: 'Attribute definition not found' },
        { status: 404 }
      );
    }

    const existingOptions = Array.isArray(attr.options) ? attr.options : [];
    const newOption = {
      id: 'opt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      attributeDefinitionId: id,
      value: body.value.trim(),
      isActive: true,
    };

    const updatedOptions = [...existingOptions, newOption];
    await SanityStore.update('productAttribute', id, { options: updatedOptions });

    return NextResponse.json({ success: true, data: newOption }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
