import 'server-only';
import {submitAssistantTask} from '@/app/actions/assistant';
import {loadHqSummary} from './hq-summary';
import {hqCapability} from './hq-capability';
import {loadHqBoard,saveHqBoard} from './hq-store';
import {runCeoModel,runDepartmentModel} from './hq-model';
import {isDepartment,type HqDepartmentId} from './hq-org';
import {assertHqCannotExecute,isProtectedAction,type HqProtectedAction} from './hq-rules';
import {decideApproval,emptyHqBoard,findApproval,requestApproval,type HqBoard,type HqObjective,type HqPlan,type HqTask} from './hq-board';
import type {HqApproval} from './hq-rules';
import {recordHqCloudCall} from './hq-cost';
import {runLevel3Cycle,type HqCycleEvidence} from './hq-cycle';
import {SYNTHETIC_BADGE,syntheticEvidence} from './hq-synthetic';
import {getPerthIsoDate} from '@/lib/operations/dates';

function now(){return new Date().toISOString();}

async function persist(board:HqBoard){
 const saved=await saveHqBoard(board);
 return {board,saved};
}

export async function readHqOffice(){
 const [summary,loaded]=await Promise.all([loadHqSummary(),loadHqBoard()]);
 return {summary,board:{...loaded.board,capability:hqCapability()},storage:loaded.storage,note:loaded.note??loaded.board.capability.note};
}

export async function submitOwnerObjective(objective:string,options?:{urgency?:'normal'|'urgent';department?:'all'|'finance'|'ops'|'hr'|'sales';synthetic?:boolean}){
 const text=objective.trim();
 if(text.length<3||text.length>2000)throw new Error('Enter an objective between 3 and 2000 characters.');
 if(options?.synthetic){
  const result=await runSyntheticLevel3Cycle(text);
  if(result.board.objectives[0]){
   result.board.objectives[0]={...result.board.objectives[0],urgency:options.urgency??'normal',department:options.department??'all',tracker:'awaiting_owner'};
   await persist(result.board);
  }
  return result;
 }
 const capability=hqCapability();
 const summary=await loadHqSummary();
 const loaded=await loadHqBoard();
 const board=loaded.board.version===1?loaded.board:emptyHqBoard(capability);
 const objectiveId=crypto.randomUUID();
 const createdAt=now();
 board.capability=capability;
 const objectiveRow:HqObjective={id:objectiveId,text,createdAt,status:'collected',assistantTaskId:null,urgency:options?.urgency??'normal',department:options?.department??'all',tracker:'waiting'};
 board.objectives=[objectiveRow,...board.objectives].slice(0,40);
 const collectTask:HqTask={id:crypto.randomUUID(),department:'ceo',title:'Collect live Office evidence for the owner objective',stage:'collect',status:'done',evidence:`Collected ${summary.generatedAt}. Unavailable: ${summary.unavailable.join(', ')||'none'}.`,createdAt};
 board.tasks=[collectTask,...board.tasks].slice(0,80);

 if(capability.cloudAi){
  try{
   const {result,model}=await runCeoModel(text,summary,board.capability.usage);
   board.capability={...board.capability,usage:recordHqCloudCall(board.capability.usage)};
   const plan:HqPlan={id:crypto.randomUUID(),objectiveId,source:'model',model,createdAt:now(),summary:result.summary,priorities:result.priorities,delegations:result.delegations,conflicts:result.conflicts,decisionsNeeded:result.decisionsNeeded,coverage:result.coverage};
   board.plans=[plan,...board.plans].slice(0,40);
   board.objectives[0]={...board.objectives[0],status:'planned'};
   board.tasks=[
    ...result.delegations.map(item=>({id:crypto.randomUUID(),department:item.department,title:item.task,stage:'prepare' as const,status:'open' as const,evidence:item.evidence,createdAt:now()})),
    ...board.tasks
   ].slice(0,80);
   board.decisions=[...result.decisionsNeeded.map(item=>({id:crypto.randomUUID(),title:item,detail:'CEO asked the owner to decide.',createdAt:now(),ownerRequired:true})),...board.decisions].slice(0,40);
  }catch(error){
   board.objectives[0]={...board.objectives[0],status:'error'};
   board.decisions=[{id:crypto.randomUUID(),title:'CEO model run failed',detail:error instanceof Error?error.message:'Cloud AI could not finish.',createdAt:now(),ownerRequired:false},...board.decisions];
  }
 }else if(capability.macAssistant){
  const queued=await submitAssistantTask(crypto.randomUUID(),`HQ CEO objective from the owner: ${text}. Use live Office evidence. Do not pay, send or delete.`);
  board.objectives[0]={...board.objectives[0],status:queued.ok?'queued':'error',assistantTaskId:null};
  board.decisions=[{id:crypto.randomUUID(),title:'CEO plan waiting for the existing assistant',detail:queued.message,createdAt:now(),ownerRequired:false},...board.decisions];
 }else{
  board.objectives[0]={...board.objectives[0],status:'needs_configuration'};
  board.decisions=[{id:crypto.randomUUID(),title:'AI CEO is not configured',detail:capability.note,createdAt:now(),ownerRequired:false},...board.decisions];
 }
 board.updatedAt=now();
 const saved=await persist(board);
 return {...saved,summary,capability};
}

export async function runDepartmentCycle(department:string,objective:string){
 if(!isDepartment(department))throw new Error('Choose HR, Operations, Finance, Sales/BD or Audit.');
 const capability=hqCapability();
 const summary=await loadHqSummary();
 const loaded=await loadHqBoard();
 const board=loaded.board;
 const room=summary.rooms[department];
 const createdAt=now();
 const collectTask:HqTask={id:crypto.randomUUID(),department,title:`${department} collector gathered live records`,stage:'collect',status:'done',evidence:`${room.count} live items. ${room.records[0]?.title??'No recent record.'}`,createdAt};
 board.tasks=[collectTask,...board.tasks].slice(0,80);

 if(capability.cloudAi){
  try{
   const {result}=await runDepartmentModel(department,objective||room.summary,summary,board.capability.usage);
   board.capability={...board.capability,usage:recordHqCloudCall(board.capability.usage)};
   const prepared:HqTask={id:crypto.randomUUID(),department,title:`${department} preparer drafted work`,stage:'prepare',status:'done',evidence:result.prepared.join(' · ')||result.coverage,createdAt:now()};
   const verified:HqTask={id:crypto.randomUUID(),department,title:`${department} verifier ${result.verification.ok?'accepted':'flagged'} the pack`,stage:'verify',status:result.verification.ok?'done':'blocked',evidence:result.verification.issues.join(' · ')||result.coverage,createdAt:now()};
   board.tasks=[verified,prepared,...board.tasks].slice(0,80);
   board.handoffs=[...result.handoffs.map(item=>({id:crypto.randomUUID(),from:department as HqDepartmentId,to:item.to,item:item.item,verified:result.verification.ok,createdAt:now()})),...board.handoffs].slice(0,40);
  }catch(error){
   const blocked:HqTask={id:crypto.randomUUID(),department,title:`${department} prepare/verify waiting`,stage:'prepare',status:'blocked',evidence:error instanceof Error?error.message:'Model run failed',createdAt:now()};
   board.tasks=[blocked,...board.tasks];
  }
 }else{
  const blocked:HqTask={id:crypto.randomUUID(),department,title:`${department} prepare/verify needs AI configuration`,stage:'prepare',status:'blocked',evidence:capability.note,createdAt:now()};
  board.tasks=[blocked,...board.tasks].slice(0,80);
 }
 board.updatedAt=now();
 const saved=await persist(board);
 return {...saved,summary,capability,department};
}

export async function requestHqApproval(action:string,target:string,summary:string){
 if(!isProtectedAction(action))throw new Error('Only payment, external email, external message or deletion needs this approval.');
 const loaded=await loadHqBoard();
 const board=requestApproval(loaded.board,action,target.trim()||'unspecified',summary.trim()||action);
 board.updatedAt=now();
 return persist(board);
}

export async function decideHqApproval(id:string,decision:'approved'|'rejected',ownerId:string){
 const loaded=await loadHqBoard();
 if(!findApproval(loaded.board,id))throw new Error('Approval request not found.');
 const board=decideApproval(loaded.board,id,decision,ownerId);
 board.updatedAt=now();
 return persist(board);
}

export async function executeHqProtectedAction(action:string,approvalId:string){
 if(!isProtectedAction(action))throw new Error('Unknown protected action.');
 const loaded=await loadHqBoard();
 assertHqCannotExecute(action as HqProtectedAction,findApproval(loaded.board,approvalId));
}

function liveEvidence(summary:Awaited<ReturnType<typeof loadHqSummary>>,objective:string):HqCycleEvidence{
 const hoursMetric=summary.rooms.ops.metrics.find(item=>item.label==='Сүүлийн цаг')?.value??'0';
 const hours=Number(String(hoursMetric).replace(/,/g,''))||0;
 return {
  mode:'live_evidence',
  objective:objective||'Review live Office evidence and close department handoffs',
  hours,
  billedHours:0,
  pendingHours:hours,
  remittanceReceived:summary.rooms.finance.count>0,
  bankDepositConfirmed:false,
  inductionMissing:summary.rooms.hr.count>0
 };
}

async function applyCycle(evidence:HqCycleEvidence,synthetic:boolean){
 const summary=await loadHqSummary().catch(()=>null);
 const loaded=await loadHqBoard();
 const board=loaded.board;
 const cycle=runLevel3Cycle(evidence);
 board.cycle=cycle;
 board.synthetic=synthetic;
 board.capability=hqCapability(process.env,board.capability.usage,synthetic);
 const objectiveRow:HqObjective={id:crypto.randomUUID(),text:evidence.objective,createdAt:cycle.startedAt,status:'planned',assistantTaskId:null,tracker:'awaiting_owner'};
 board.objectives=[objectiveRow,...board.objectives].slice(0,40);
 const plan:HqPlan={id:crypto.randomUUID(),objectiveId:objectiveRow.id,source:'none',model:null,createdAt:cycle.finishedAt,summary:cycle.ceoSummary,priorities:cycle.findings.map(item=>item.text),delegations:cycle.findings.filter(item=>item.department!=='audit').map(item=>({department:item.department,task:item.text,evidence:item.evidenceRef})),conflicts:cycle.audit.findings.filter(item=>item.severity==='contradiction').map(item=>item.title),decisionsNeeded:cycle.handoffs.filter(item=>item.resolution==='needs_owner').map(item=>item.reply||item.question),coverage:cycle.label};
 board.plans=[plan,...board.plans].slice(0,40);
 board.handoffs=[...cycle.handoffs.map(item=>({id:item.id,from:item.fromDept,to:item.toDept,item:item.question,verified:item.resolution==='resolved',createdAt:item.repliedAt||cycle.startedAt})),...board.handoffs].slice(0,40);
 const paymentDraft:HqApproval={id:crypto.randomUUID(),action:'payment',target:synthetic?'SYN-PAY-1001':'live-pay-draft',summary:synthetic?'Synthetic payment draft — TEST ONLY. Cannot execute without owner approval.':'Payment draft from live evidence. Cannot execute without owner approval.',status:'pending',requestedAt:cycle.finishedAt,decidedAt:null,decidedBy:null};
 const mailDraft:HqApproval={id:crypto.randomUUID(),action:'external_email',target:synthetic?'SYN-MAIL-1001':'live-mail-draft',summary:synthetic?'Synthetic client email draft — TEST ONLY. Cannot send without owner approval.':'Client email draft. Cannot send without owner approval.',status:'pending',requestedAt:cycle.finishedAt,decidedAt:null,decidedBy:null};
 board.approvals=[paymentDraft,mailDraft,...board.approvals].slice(0,40);
 board.updatedAt=now();
 const saved=await persist(board);
 return {...saved,summary,capability:board.capability,cycle,badge:synthetic?SYNTHETIC_BADGE:null};
}

export async function runSyntheticLevel3Cycle(objective?:string){
 return applyCycle(syntheticEvidence(objective),true);
}

export async function runLiveLevel3Cycle(objective?:string){
 const summary=await loadHqSummary();
 return applyCycle(liveEvidence(summary,objective||''),false);
}

export function hqToday(){return getPerthIsoDate();}
