import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      status: 'VALID',
      licenseType: 'ENTERPRISE_WEB',
      validUntil: '2099-12-31',
    },
  });
}
