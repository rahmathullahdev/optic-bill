import { NextResponse } from 'next/server';
import { SanityStore, nextDocumentNumber } from '@/lib/sanity/db';
import { requireAuth, isAuthResponse } from '@/lib/auth';
export async function POST(req: Request) {
  const auth = await requireAuth(req,['ADMIN']); if (isAuthResponse(auth)) return auth;
  const body = await req.json().catch(()=>({})); const rows = Array.isArray(body.rows)?body.rows:Array.isArray(body.items)?body.items:[];
  let created=0; const errors:any[]=[];
  for(const r of rows){ try{ const name=r.fullName||r.name; await SanityStore.create('customer',{...r,name,fullName:name,customerCode:r.customerCode||await nextDocumentNumber('customer','CUST',1000),balance:Number(r.balance||0),totalPurchases:Number(r.totalPurchases||0)}); created++; } catch(e:any){errors.push(e.message);} }
  return NextResponse.json({success:true,data:{created,failed:errors.length,errors}});
}
