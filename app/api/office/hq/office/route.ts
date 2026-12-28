import {after,NextResponse} from 'next/server';
import {z} from 'zod';
import {getSessionProfile} from '@/lib/auth/session';
import {decideHqApproval,notifyHqWake,readHqBoardOnly,readHqOffice,replyOwnerTask,submitOwnerTask} from '@/lib/office/hq-runtime';
import {HqStorageError} from '@/lib/office/hq-store';

export const dynamic='force-dynamic';
export const maxDuration=60;

async function admin(){
 const session=await getSessionProfile().catch(()=>null);
 if(!session)return {error:NextResponse.json({error:'Sign in required'},{status:401,headers:{'Cache-Control':'no-store'}})};
 if(session.profile.role!=='admin'||!session.profile.is_active)return {error:NextResponse.json({error:'Finance admin required'},{status:403,headers:{'Cache-Control':'no-store'}})};
 return {session};
}

export async function GET(request:Request){
 const auth=await admin();
 if(auth.error)return auth.error;
 try{
  if(new URL(request.url).searchParams.get('scope')==='board')return NextResponse.json(await readHqBoardOnly(),{headers:{'Cache-Control':'private, no-store'}});
  return NextResponse.json(await readHqOffice(),{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){
  const status=error instanceof HqStorageError?503:503;
  return NextResponse.json({error:'HQ office could not be loaded.'},{status,headers:{'Cache-Control':'no-store'}});
 }
}

const bodySchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('objective'),objective:z.string().min(3).max(2000),urgency:z.enum(['normal','urgent']).optional(),department:z.enum(['all','finance','ops','hr','sales']).optional(),requestId:z.string().uuid().optional()}),
 z.object({action:z.literal('decide_approval'),id:z.string().uuid(),decision:z.enum(['approved','rejected'])}),
 z.object({action:z.literal('reply_task'),id:z.string().uuid(),reply:z.string().min(1).max(2000)})
]);

export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid origin'},{status:403});
 const auth=await admin();
 if(auth.error)return auth.error;
 const parsed=bodySchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:'Invalid HQ request'},{status:400});
 try{
  const body=parsed.data;
  if(body.action==='objective'){
   const requestId=body.requestId??crypto.randomUUID();
   const office=await submitOwnerTask(body.objective,{urgency:body.urgency,department:body.department,requestId});
   after(()=>notifyHqWake('task',requestId));
   return NextResponse.json(office,{headers:{'Cache-Control':'no-store'}});
  }
  if(body.action==='reply_task'){
   const office=await replyOwnerTask(body.id,body.reply);
   after(()=>notifyHqWake('task',body.id));
   return NextResponse.json(office,{headers:{'Cache-Control':'no-store'}});
  }
  const office=await decideHqApproval(body.id,body.decision,auth.session.userId);
  after(()=>notifyHqWake('decision',body.id));
  return NextResponse.json(office,{headers:{'Cache-Control':'no-store'}});
 }catch(error){
  const message=error instanceof HqStorageError?'Оффисын самбар хадгалагдсангүй. Дахин оролдоно уу.':error instanceof Error?error.message:'Хүсэлт амжилтгүй.';
  const status=error instanceof HqStorageError?503:400;
  return NextResponse.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
 }
}
