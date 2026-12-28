import {NextResponse} from 'next/server';
import {z} from 'zod';
import {bearerToken,tokenMatchesHash} from '@/lib/office/hq-bridge-auth';
import {claimHqTask,clearHqWebhook,listBridgeTasks,listHqDecisions,publishHqAudit,publishHqComm,publishHqDecision,publishHqHandoff,publishHqWork,registerHqWebhook,requirePairedToken,updateHqTask} from '@/lib/office/hq-runtime';
import {loadHqSummary} from '@/lib/office/hq-summary';
import {HqStorageError,sealWebhookSecret} from '@/lib/office/hq-store';
import {assertSafeHqWebhookUrl} from '@/lib/office/hq-webhook';

export const dynamic='force-dynamic';
export const maxDuration=60;

const headers={'Cache-Control':'no-store'};

async function bridge(request:Request){
 try{
  await requirePairedToken(bearerToken(request.headers.get('authorization')),tokenMatchesHash);
  return null;
 }catch(error){
  const message=error instanceof Error?error.message:'Bridge authentication required.';
  return NextResponse.json({error:message},{status:error instanceof HqStorageError?503:401,headers});
 }
}

export async function GET(request:Request){
 const denied=await bridge(request);
 if(denied)return denied;
 const view=new URL(request.url).searchParams.get('view')??'tasks';
 try{
  if(view==='tasks')return NextResponse.json({tasks:await listBridgeTasks()},{headers});
  if(view==='decisions')return NextResponse.json({decisions:await listHqDecisions()},{headers});
  if(view==='summary')return NextResponse.json({summary:await loadHqSummary()},{headers});
  return NextResponse.json({error:'Unknown bridge view'},{status:400,headers});
 }catch(error){
  return NextResponse.json({error:error instanceof Error?error.message:'Bridge read failed'},{status:error instanceof HqStorageError?503:400,headers});
 }
}

const bodySchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('claim'),id:z.string().uuid()}),
 z.object({action:z.literal('update_task'),id:z.string().uuid(),status:z.enum(['queued','in_progress','needs_owner','done','failed']),result:z.string().max(4000).nullable().optional()}),
 z.object({action:z.literal('publish_work'),id:z.string().uuid(),department:z.enum(['ceo','hr','ops','finance','sales','audit','archive']),title:z.string().min(1).max(200),detail:z.string().max(2000),status:z.enum(['open','waiting','done','blocked']),sourceRef:z.string().max(300),at:z.string().min(10).max(40)}),
 z.object({action:z.literal('publish_decision'),id:z.string().uuid(),title:z.string().min(1).max(200),detail:z.string().max(2000),decisionAction:z.enum(['review','payment','external_email','external_message','delete']).optional(),target:z.string().max(200).optional()}),
 z.object({action:z.literal('publish_comm'),id:z.string().uuid(),department:z.enum(['ceo','hr','ops','finance','sales','audit']),sender:z.string().min(1).max(120),receiver:z.string().min(1).max(120),message:z.string().min(1).max(2000),at:z.string().min(10).max(40)}),
 z.object({action:z.literal('publish_audit'),id:z.string().uuid(),title:z.string().min(1).max(200),detail:z.string().max(2000),severity:z.enum(['info','contradiction','gap']).optional(),at:z.string().min(10).max(40)}),
 z.object({action:z.literal('publish_handoff'),id:z.string().uuid(),from:z.enum(['ceo','hr','ops','finance','sales','audit']),to:z.enum(['ceo','hr','ops','finance','sales','audit','archive','owner']),item:z.string().min(1).max(300),verified:z.boolean().optional()}),
 z.object({action:z.literal('register_webhook'),url:z.string().url().max(500),secret:z.string().min(16).max(200)}),
 z.object({action:z.literal('clear_webhook')})
]);

export async function POST(request:Request){
 const denied=await bridge(request);
 if(denied)return denied;
 const parsed=bodySchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:'Invalid bridge request'},{status:400,headers});
 try{
  const body=parsed.data;
  if(body.action==='claim')return NextResponse.json({task:await claimHqTask(body.id)},{headers});
  if(body.action==='update_task')return NextResponse.json({task:await updateHqTask(body.id,body.status,body.result??null)},{headers});
  if(body.action==='publish_work')return NextResponse.json({item:await publishHqWork({id:body.id,department:body.department,title:body.title,detail:body.detail,status:body.status,sourceRef:body.sourceRef,at:body.at,updatedAt:body.at})},{headers});
  if(body.action==='publish_decision')return NextResponse.json({decision:await publishHqDecision({id:body.id,title:body.title,detail:body.detail,action:body.decisionAction??'review',target:body.target??'',status:'pending',requestedAt:new Date().toISOString(),decidedAt:null,decidedBy:null})},{headers});
  if(body.action==='publish_comm')return NextResponse.json({item:await publishHqComm(body)},{headers});
  if(body.action==='publish_audit')return NextResponse.json({item:await publishHqAudit({id:body.id,title:body.title,detail:body.detail,severity:body.severity??'info',at:body.at})},{headers});
  if(body.action==='publish_handoff')return NextResponse.json({item:await publishHqHandoff({id:body.id,from:body.from,to:body.to,item:body.item,verified:Boolean(body.verified),createdAt:new Date().toISOString()})},{headers});
  if(body.action==='register_webhook'){
   const url=await assertSafeHqWebhookUrl(body.url);
   return NextResponse.json(await registerHqWebhook(url.toString(),body.secret,sealWebhookSecret),{headers});
  }
  return NextResponse.json(await clearHqWebhook(),{headers});
 }catch(error){
  return NextResponse.json({error:error instanceof Error?error.message:'Bridge write failed'},{status:error instanceof HqStorageError?503:400,headers});
 }
}
