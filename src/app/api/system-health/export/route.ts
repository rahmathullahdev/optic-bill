import { NextResponse } from 'next/server';
import os from 'os';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  const memory = process.memoryUsage();
  const payload = { generatedAt: new Date().toISOString(), platform: os.platform(), arch: os.arch(), hostname: os.hostname(), uptimeSeconds: Math.floor(process.uptime()), memory };
  return new NextResponse(JSON.stringify(payload, null, 2), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="diagnostics.json"' } });
}
