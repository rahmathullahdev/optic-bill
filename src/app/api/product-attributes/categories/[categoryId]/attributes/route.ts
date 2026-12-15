import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ categoryId: string }> }
) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const { categoryId } = await params;

    // Categories are referenced two ways in this dataset: by Sanity _id
    // ("category.1", what the categories API returns) and by the short id
    // ("1", what older product documents store). Match both so attributes
    // load for new and existing products alike.
    const raw = String(categoryId);
    const short = raw.replace(/^category\./, '');
    const long = `category.${short}`;

    // Fetch all attributes configured for this category
    const attributes = await SanityStore.fetchAll(
      'productAttribute',
      'categoryId in [$short, $long]',
      { short, long }
    );

    // Ensure options array exists on each attribute definition
    const formatted = attributes.map((attr: any) => ({
      ...attr,
      options: Array.isArray(attr.options) ? attr.options : [],
    }));

    // Sort by displayOrder ascending
    formatted.sort((a: any, b: any) => (a.displayOrder || 0) - (b.displayOrder || 0));

    return NextResponse.json({ success: true, data: formatted });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
