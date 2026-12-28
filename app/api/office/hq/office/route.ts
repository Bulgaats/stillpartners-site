import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSessionProfile} from '@/lib/auth/session';
import {decideHqApproval,readHqOffice,submitOwnerTask} from '@/lib/office/hq-runtime';
import {HqStorageError} from '@/lib/office/hq-store';

export const dynamic='force-dynamic';
export const maxDuration=60;

async function admin(){
 const session=await getSessionProfile().catch(()=>null);
 if(!session)return {error:NextResponse.json({error:'Sign in required'},{status:401,headers:{'Cache-Control':'no-store'}})};
 if(session.profile.role!=='admin'||!session.profile.is_active)return {error:NextResponse.json({error:'Finance admin required'},{status:403,headers:{'Cache-Control':'no-store'}})};
 return {session};
}

export async function GET(){
 const auth=await admin();
 if(auth.error)return auth.error;
 try{
  return NextResponse.json(await readHqOffice(),{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){
  const status=error instanceof HqStorageError?503:503;
  return NextResponse.json({error:'HQ office could not be loaded.'},{status,headers:{'Cache-Control':'no-store'}});
 }
}

const bodySchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('objective'),objective:z.string().min(3).max(2000),urgency:z.enum(['normal','urgent']).optional(),department:z.enum(['all','finance','ops','hr','sales']).optional()}),
 z.object({action:z.literal('decide_approval'),id:z.string().uuid(),decision:z.enum(['approved','rejected'])})
]);

export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid origin'},{status:403});
 const auth=await admin();
 if(auth.error)return auth.error;
 const parsed=bodySchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:'Invalid HQ request'},{status:400});
 try{
  const body=parsed.data;
  if(body.action==='objective')return NextResponse.json(await submitOwnerTask(body.objective,{urgency:body.urgency,department:body.department}),{headers:{'Cache-Control':'no-store'}});
  return NextResponse.json(await decideHqApproval(body.id,body.decision,auth.session.userId),{headers:{'Cache-Control':'no-store'}});
 }catch(error){
  const message=error instanceof Error?error.message:'HQ request failed';
  const status=error instanceof HqStorageError?503:400;
  return NextResponse.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
 }
}
