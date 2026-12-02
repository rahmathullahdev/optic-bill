import { NextResponse } from 'next/server';
import os from 'os';
import crypto from 'crypto';
export async function GET() {
  const raw = `${os.hostname()}|${os.platform()}|${os.arch()}|${os.cpus()?.[0]?.model || ''}`;
  const hardwareId = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32).toUpperCase();
  return NextResponse.json({ success: true, hardwareId });
}
