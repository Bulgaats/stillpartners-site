import 'server-only';
import {z} from 'zod';
import {cloudConfig} from './cloud/config';
import {assertHqCloudCallAllowed,type HqCostUsage} from './hq-cost';
import type {HqSummary} from './hq-types';
import {HQ_BUSINESS_RULES} from './hq-rules';
import type {HqDepartmentId} from './hq-org';

const ceoSchema=z.object({
 summary:z.string().min(1).max(2000),
 priorities:z.array(z.string().max(240)).max(12),
 delegations:z.array(z.object({department:z.enum(['hr','ops','finance','sales','audit']),task:z.string().max(400),evidence:z.string().max(400)})).max(16),
 conflicts:z.array(z.string().max(240)).max(8),
 decisionsNeeded:z.array(z.string().max(240)).max(8),
 coverage:z.string().max(800)
});

const deptSchema=z.object({
 collected:z.array(z.string().max(240)).max(12),
 prepared:z.array(z.string().max(240)).max(12),
 verification:z.object({ok:z.boolean(),issues:z.array(z.string().max(240)).max(8)}),
 handoffs:z.array(z.object({to:z.enum(['hr','ops','finance','sales','audit','archive','ceo','owner']),item:z.string().max(240)})).max(8),
 needsApproval:z.array(z.string().max(240)).max(8),
 coverage:z.string().max(800)
});

export type HqCeoModelResult=z.infer<typeof ceoSchema>;
export type HqDeptModelResult=z.infer<typeof deptSchema>;

async function runModel(instructions:string,payload:unknown,schema:Record<string,unknown>,name:string,usage:HqCostUsage){
 const config=cloudConfig();
 if(!config.enabled)throw new Error('Cloud AI is not activated');
 assertHqCloudCallAllowed(usage);
 const key=process.env.OPENAI_API_KEY;
 if(!key)throw new Error('Cloud AI key is not configured');
 const response=await fetch('https://api.openai.com/v1/responses',{
  method:'POST',
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({
   model:config.model,
   reasoning:{effort:config.effort},
   store:false,
   instructions,
   input:[{role:'user',content:JSON.stringify(payload)}],
   max_output_tokens:4000,
   text:{format:{type:'json_schema',name,strict:true,schema}}
  }),
  signal:AbortSignal.timeout(120000)
 });
 if(!response.ok)throw new Error('Cloud AI request failed. Check API access, quota and model configuration.');
 const body=await response.json() as {status?:string;output?:{type?:string;content?:{type?:string;text?:string}[]}[]};
 if(body.status!=='completed'||!Array.isArray(body.output))throw new Error('Cloud AI response incomplete.');
 const text=body.output.filter(item=>item.type==='message').flatMap(item=>item.content??[]).filter(item=>item.type==='output_text').map(item=>item.text??'').join('');
 return JSON.parse(text) as unknown;
}

const ceoJsonSchema={
 type:'object',additionalProperties:false,
 required:['summary','priorities','delegations','conflicts','decisionsNeeded','coverage'],
 properties:{
  summary:{type:'string'},
  priorities:{type:'array',items:{type:'string'}},
  delegations:{type:'array',items:{type:'object',additionalProperties:false,required:['department','task','evidence'],properties:{department:{type:'string',enum:['hr','ops','finance','sales','audit']},task:{type:'string'},evidence:{type:'string'}}}},
  conflicts:{type:'array',items:{type:'string'}},
  decisionsNeeded:{type:'array',items:{type:'string'}},
  coverage:{type:'string'}
 }
};

const deptJsonSchema={
 type:'object',additionalProperties:false,
 required:['collected','prepared','verification','handoffs','needsApproval','coverage'],
 properties:{
  collected:{type:'array',items:{type:'string'}},
  prepared:{type:'array',items:{type:'string'}},
  verification:{type:'object',additionalProperties:false,required:['ok','issues'],properties:{ok:{type:'boolean'},issues:{type:'array',items:{type:'string'}}}},
  handoffs:{type:'array',items:{type:'object',additionalProperties:false,required:['to','item'],properties:{to:{type:'string',enum:['hr','ops','finance','sales','audit','archive','ceo','owner']},item:{type:'string'}}}},
  needsApproval:{type:'array',items:{type:'string'}},
  coverage:{type:'string'}
 }
};

function evidencePack(summary:HqSummary){
 return {
  today:summary.today,
  generatedAt:summary.generatedAt,
  unavailable:summary.unavailable,
  rooms:Object.fromEntries(Object.entries(summary.rooms).map(([id,room])=>[id,{count:room.count,metrics:room.metrics,records:room.records.map(r=>({title:r.title,detail:r.detail,at:r.at}))}])),
  rules:HQ_BUSINESS_RULES
 };
}

export async function runCeoModel(objective:string,summary:HqSummary,usage:HqCostUsage){
 const raw=await runModel(
  'You are the Still Partners AI CEO. The owner sits above you. Plan from the supplied live Office evidence and business rules only. Do not invent balances, payments, emails or completed work. Do not pay, send messages or delete. Delegate to HR, Operations, Finance, Sales/BD and Independent Audit. Archive is a filing cabinet, not a department. Return JSON only.',
  {objective,evidence:evidencePack(summary)},
  ceoJsonSchema,
  'hq_ceo_plan',
  usage
 );
 return {result:ceoSchema.parse(raw),model:cloudConfig().model};
}

export async function runDepartmentModel(department:HqDepartmentId,objective:string,summary:HqSummary,usage:HqCostUsage){
 const raw=await runModel(
  `You are the Still Partners ${department} department team: collector, preparer and independent verifier. Use only supplied live evidence. Collect, prepare, then independently verify. Hand verified work to the next department. Do not pay, send or delete. Archive is filing only. Return JSON only.`,
  {department,objective,evidence:evidencePack(summary)},
  deptJsonSchema,
  'hq_department_cycle',
  usage
 );
 return {result:deptSchema.parse(raw),model:cloudConfig().model};
}
