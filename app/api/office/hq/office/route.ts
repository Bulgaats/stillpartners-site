import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSessionProfile} from '@/lib/auth/session';
import {decideHqApproval,executeHqProtectedAction,readHqOffice,requestHqApproval,runDepartmentCycle,runLiveLevel3Cycle,runSyntheticLevel3Cycle,submitOwnerObjective} from '@/lib/office/hq-runtime';

export const dynamic='force-dynamic';
export const maxDuration=120;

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
 }catch{
  return NextResponse.json({error:'HQ office could not be loaded.'},{status:503,headers:{'Cache-Control':'no-store'}});
 }
}

const bodySchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('objective'),objective:z.string().min(3).max(2000),urgency:z.enum(['normal','urgent']).optional(),department:z.enum(['all','finance','ops','hr','sales']).optional(),synthetic:z.boolean().optional()}),
 z.object({action:z.literal('department'),department:z.string().min(2).max(20),objective:z.string().max(2000).optional()}),
 z.object({action:z.literal('request_approval'),protectedAction:z.string(),target:z.string().max(200),summary:z.string().max(400)}),
 z.object({action:z.literal('decide_approval'),id:z.string().uuid(),decision:z.enum(['approved','rejected'])}),
 z.object({action:z.literal('execute_protected'),protectedAction:z.string(),approvalId:z.string().uuid()}),
 z.object({action:z.literal('synthetic_cycle'),objective:z.string().max(2000).optional()}),
 z.object({action:z.literal('live_cycle'),objective:z.string().max(2000).optional()})
]);

export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid origin'},{status:403});
 const auth=await admin();
 if(auth.error)return auth.error;
 const parsed=bodySchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:'Invalid HQ request'},{status:400});
 try{
  const body=parsed.data;
  if(body.action==='objective')return NextResponse.json(await submitOwnerObjective(body.objective,{urgency:body.urgency,department:body.department,synthetic:body.synthetic}),{headers:{'Cache-Control':'no-store'}});
  if(body.action==='department')return NextResponse.json(await runDepartmentCycle(body.department,body.objective??''),{headers:{'Cache-Control':'no-store'}});
  if(body.action==='request_approval')return NextResponse.json(await requestHqApproval(body.protectedAction,body.target,body.summary),{headers:{'Cache-Control':'no-store'}});
  if(body.action==='decide_approval')return NextResponse.json(await decideHqApproval(body.id,body.decision,auth.session.userId),{headers:{'Cache-Control':'no-store'}});
  if(body.action==='synthetic_cycle')return NextResponse.json(await runSyntheticLevel3Cycle(body.objective),{headers:{'Cache-Control':'no-store'}});
  if(body.action==='live_cycle')return NextResponse.json(await runLiveLevel3Cycle(body.objective),{headers:{'Cache-Control':'no-store'}});
  await executeHqProtectedAction(body.protectedAction,body.approvalId);
  return NextResponse.json({error:'HQ does not execute protected actions'},{status:409});
 }catch(error){
  const message=error instanceof Error?error.message:'HQ request failed';
  const status=/approval required|does not pay|does not execute/i.test(message)?409:400;
  return NextResponse.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
 }
}
