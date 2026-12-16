import { SanityStore } from '@/lib/sanity/db';

/** Records a sign-in attempt for the audit log and the Login report. Never blocks the sign-in itself. */
export async function recordLogin(req: Request, email: string, user: any | null, result: 'SUCCESS' | 'FAILURE', details?: string): Promise<void> {
  try {
    await SanityStore.create('auditLog', {
      action: 'LOGIN', module: 'AUTH', result, details: details || null, timestamp: new Date().toISOString(),
      userId: user?.id || null,
      user: { id: user?.id || '', fullName: user?.fullName || user?.name || email, email },
      ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || null,
      device: req.headers.get('user-agent')?.slice(0, 300) || null,
    });
  } catch (error) {
    console.warn('Could not record the sign-in:', error);
  }
}
