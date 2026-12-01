import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function POST(req: Request) {
  const auth = await requireAuth(req,['ADMIN']); if (isAuthResponse(auth)) return auth;
  const body = await req.json().catch(()=>({})); const rows = Array.isArray(body.rows)?body.rows:Array.isArray(body.items)?body.items:[];
  let created=0; const errors:any[]=[];
  for(const r of rows){ try{ await SanityStore.create('labJob',{...r, jobTicketNumber:r.jobTicketNumber||await nextDocumentNumber('lab-job','JOB',1000), status:r.status||'PENDING'}); created++; } catch(e:any){errors.push(e.message);} }
  return NextResponse.json({success:true,data:{created,failed:errors.length,errors}});
}
