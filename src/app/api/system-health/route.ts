import { NextResponse } from 'next/server';
import os from 'os';
import { sanityClient } from '@/lib/sanity/client';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function GET(req: Request) {
  const auth = await requireAuth(req, ['ADMIN']); if (isAuthResponse(auth)) return auth;
  let dbOk = true;
  try { await sanityClient.fetch('count(*[_type == "invoice"])'); } catch { dbOk = false; }
  const memory = process.memoryUsage();
  return NextResponse.json({ success: true, data: {
    application: { version: '1.0.0', buildType: process.env.NODE_ENV || 'production', uptimeSeconds: Math.floor(process.uptime()), lastRestart: new Date(Date.now() - process.uptime()*1000).toISOString() },
    database: { status: dbOk ? 'HEALTHY' : 'UNHEALTHY', version: 'Sanity', sizeBytes: 0 },
    storage: { availableBytes: os.freemem(), totalBytes: os.totalmem(), backupsSizeBytes: 0, uploadsSizeBytes: 0, codeSizeBytes: 0 },
    backups: { status: 'UNKNOWN', lastBackupTime: null },
    diagnostics: { memoryUsageBytes: memory.rss, heapUsedBytes: memory.heapUsed },
    timestamp: new Date().toISOString(),
  }});
}
