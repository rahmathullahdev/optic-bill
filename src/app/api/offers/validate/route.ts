import { NextResponse } from 'next/server';
import { SanityStore } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';

export async function POST(req: Request) {
  const authGuard = await requireAuth(req);
  if (isAuthResponse(authGuard)) return authGuard;

  try {
    const body = await req.json();
    const { code, offerId, cartTotal, items = [] } = body;

    let offer: any = null;

    if (offerId) {
      offer = await SanityStore.fetchOne('offer', String(offerId));
    } else if (code) {
      offer = await SanityStore.findWhere('offer', 'code == $code', { code: String(code).trim().toUpperCase() });
    }

    if (!offer) {
      return NextResponse.json({
        success: true,
        data: { isValid: false, discountAmount: 0, message: 'Offer code not found' },
      });
    }

    if (offer.isActive === false) {
      return NextResponse.json({
        success: true,
        data: { isValid: false, discountAmount: 0, message: 'This offer is currently inactive' },
      });
    }

    // Check expiration date
    if (offer.validUntil) {
      const expiry = new Date(offer.validUntil).getTime();
      if (Date.now() > expiry) {
        return NextResponse.json({
          success: true,
          data: { isValid: false, discountAmount: 0, message: 'This offer has expired' },
        });
      }
    }

    const minSpend = Number(offer.minOrderValue || 0);
    const total = Number(cartTotal || 0);

    if (total < minSpend) {
      return NextResponse.json({
        success: true,
        data: {
          isValid: false,
          discountAmount: 0,
          message: `Minimum order amount of ₹${(minSpend / 100).toFixed(2)} required to apply this offer`,
        },
      });
    }

    // Scoped items calculation
    const scopedProducts = (offer.applicableProducts || []).map(String);
    const scopedCategories = (offer.applicableCategories || []).map(String);

    let eligibleTotal = total;
    if (scopedProducts.length > 0 || scopedCategories.length > 0) {
      eligibleTotal = 0;
      for (const item of items) {
        const matchesProduct = scopedProducts.includes(String(item.productId));
        const matchesCat = item.categoryId && scopedCategories.includes(String(item.categoryId));
        if (matchesProduct || matchesCat) {
          eligibleTotal += Number(item.price || 0) * Number(item.quantity || 1);
        }
      }

      if (eligibleTotal <= 0) {
        return NextResponse.json({
          success: true,
          data: {
            isValid: false,
            discountAmount: 0,
            message: 'Cart does not contain any eligible products for this offer',
          },
        });
      }
    }

    const offerValue = Number(offer.value || 0);
    let discountAmount = 0;

    if (offer.type === 'PERCENTAGE') {
      discountAmount = Math.round((eligibleTotal * offerValue) / 100);
      if (offer.maxDiscount) {
        discountAmount = Math.min(discountAmount, Number(offer.maxDiscount));
      }
    } else {
      discountAmount = offerValue;
    }

    discountAmount = Math.min(discountAmount, eligibleTotal);

    return NextResponse.json({
      success: true,
      data: {
        isValid: true,
        discountAmount,
        offer,
        message: 'Offer applied successfully',
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
