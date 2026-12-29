import {NextResponse} from 'next/server';
import {getSessionProfile} from '@/lib/auth/session';
import {loadHqSummary} from '@/lib/office/hq-summary';

export const dynamic='force-dynamic';
export const maxDuration=60;

export async function GET(){
 const session=await getSessionProfile().catch(()=>null);
 if(!session)return NextResponse.json({error:'Sign in required'},{status:401,headers:{'Cache-Control':'no-store'}});
 if(session.profile.role!=='admin'||!session.profile.is_active)return NextResponse.json({error:'Finance admin required'},{status:403,headers:{'Cache-Control':'no-store'}});
 try{
  const summary=await loadHqSummary();
  return NextResponse.json(summary,{headers:{'Cache-Control':'private, no-store'}});
 }catch{
  return NextResponse.json({error:'HQ summary could not be loaded. Retry before relying on counts.'},{status:503,headers:{'Cache-Control':'no-store'}});
 }
}

export async function POST(){
 return NextResponse.json({error:'HQ is read-only'},{status:405,headers:{Allow:'GET'}});
}
