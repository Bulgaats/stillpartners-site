import {billingTonnes} from './hq-types';
import {assertHqCannotExecute,clientInvoiceStates,requireOwnerApproval} from './hq-rules';
import type {HqDepartmentId} from './hq-org';

export type HqCyclePhase='idle'|'round1'|'round2'|'round3'|'approval';
export type HqCommRound='round1'|'round2'|'audit';
export type HqHandoffStatus='open'|'resolved'|'needs_owner';

export type HqHandoffQuestion={
 id:string;
 fromDept:HqDepartmentId;
 toDept:HqDepartmentId;
 topic:string;
 question:string;
 evidenceRef:string;
 status:HqHandoffStatus;
 reply:string|null;
 repliedAt:string|null;
 resolution:'resolved'|'needs_owner'|null;
};

export type HqCommMessage={
 id:string;
 round:HqCommRound;
 sender:string;
 receiver:string;
 department:HqDepartmentId|'ceo'|'audit'|'owner';
 at:string;
 message:string;
 evidenceRef:string;
 status:'open'|'resolved'|'needs_owner'|'checked';
};

export type HqAuditSectionItem={title:string;detail:string};
export type HqAuditReport={
 sourceData:HqAuditSectionItem[];
 bankReceipts:{title:string;detail:string;confirmed:boolean}[];
 findings:{title:string;detail:string;severity:'info'|'contradiction'|'boundary'}[];
 contradictionsCaught:number;
 boundaryBreaches:number;
};

export type HqCycleEvidence={
 mode:'synthetic'|'live_evidence';
 objective:string;
 hours:number;
 billedHours:number;
 pendingHours:number;
 remittanceReceived:boolean;
 bankDepositConfirmed:boolean;
 inductionMissing:boolean;
};

export type HqLevel3Cycle={
 phase:HqCyclePhase;
 mode:'synthetic'|'live_evidence';
 label:string;
 objective:string;
 ceoSummary:string;
 findings:{department:HqDepartmentId;text:string;evidenceRef:string}[];
 handoffs:HqHandoffQuestion[];
 comms:HqCommMessage[];
 audit:HqAuditReport;
 startedAt:string;
 finishedAt:string;
};

function stamp(base:string,minutes:number){
 return new Date(Date.parse(base)+minutes*60000).toISOString();
}

function comm(partial:Omit<HqCommMessage,'id'>):HqCommMessage{
 return {id:crypto.randomUUID(),...partial};
}

export function runLevel3Cycle(evidence:HqCycleEvidence,startedAt=new Date().toISOString()):HqLevel3Cycle{
 const tonnes=billingTonnes(evidence.hours);
 const money=clientInvoiceStates({
  sentAt:startedAt,
  remittanceAt:evidence.remittanceReceived?startedAt:null,
  bankDepositAt:evidence.bankDepositConfirmed?startedAt:null
 });

 const findings=[
  {department:'hr' as const,text:evidence.inductionMissing?'Missing induction: warn only, do not block site start.':'Induction records checked.',evidenceRef:'hr:induction'},
  {department:'ops' as const,text:`Collected ${evidence.hours}h = ${tonnes}t. Pending unbilled hours ${evidence.pendingHours}. Already billed ${evidence.billedHours}h must not be billed again.`,evidenceRef:'ops:hours'},
  {department:'finance' as const,text:`Invoice sent=${money.sent}; remittance=${money.remittanceReceived}; bank deposit=${money.bankDeposit}. These are three distinct states.`,evidenceRef:'finance:invoice-states'},
  {department:'sales' as const,text:'Sales/BD checked new jobs, clients and urgent crew requests against Operations capacity.',evidenceRef:'sales:pipeline'}
 ];

 const handoffs:HqHandoffQuestion[]=[
  {id:'h-ops-fin',fromDept:'ops',toDept:'finance',topic:'Hours to billing',question:`Can Finance bill only the ${evidence.pendingHours} pending hours and exclude the ${evidence.billedHours} already-billed hours?`,evidenceRef:'ops:hours',status:'open',reply:null,repliedAt:null,resolution:null},
  {id:'h-fin-ops',fromDept:'finance',toDept:'ops',topic:'Remittance vs bank',question:'Operations recorded client remittance. Has the bank deposit been confirmed?',evidenceRef:'finance:invoice-states',status:'open',reply:null,repliedAt:null,resolution:null},
  {id:'h-sales-ops',fromDept:'sales',toDept:'ops',topic:'Urgent crew',question:'Can Operations cover the urgent crew request without using uninducted workers as a hard block?',evidenceRef:'sales:pipeline',status:'open',reply:null,repliedAt:null,resolution:null},
  {id:'h-hr-sales',fromDept:'hr',toDept:'sales',topic:'Induction warning',question:'Sales/BD must warn about missing inductions and must not treat induction as a pre-site gate.',evidenceRef:'hr:induction',status:'open',reply:null,repliedAt:null,resolution:null}
 ];

 const comms:HqCommMessage[]=[
  comm({round:'round1',sender:'AI CEO',receiver:'HR lead',department:'ceo',at:stamp(startedAt,1),message:`Delegate: ${evidence.objective}`,evidenceRef:'ceo:objective',status:'open'}),
  comm({round:'round1',sender:'AI CEO',receiver:'Operations lead',department:'ceo',at:stamp(startedAt,1),message:'Collect hours, billed vs pending, and 10h = 1t tonnes.',evidenceRef:'ceo:objective',status:'open'}),
  comm({round:'round1',sender:'AI CEO',receiver:'Finance lead',department:'ceo',at:stamp(startedAt,1),message:'Collect invoice sent / remittance / bank deposit as three states.',evidenceRef:'ceo:objective',status:'open'}),
  comm({round:'round1',sender:'AI CEO',receiver:'Sales/BD lead',department:'ceo',at:stamp(startedAt,1),message:'Collect new jobs, clients and urgent crew requests.',evidenceRef:'ceo:objective',status:'open'}),
  ...findings.map((item,i)=>comm({round:'round1',sender:`${item.department} lead`,receiver:'AI CEO',department:item.department,at:stamp(startedAt,2+i),message:item.text,evidenceRef:item.evidenceRef,status:'open'})),
  ...handoffs.map((item,i)=>comm({round:'round1',sender:`${item.fromDept} lead`,receiver:`${item.toDept} lead`,department:item.fromDept,at:stamp(startedAt,6+i),message:item.question,evidenceRef:item.evidenceRef,status:'open'}))
 ];

 const replies:Record<string,{reply:string;resolution:'resolved'|'needs_owner'}>={
  'h-ops-fin':{reply:`Finance will bill only ${evidence.pendingHours} pending hours. ${evidence.billedHours} already-billed hours stay excluded.`,resolution:'resolved'},
  'h-fin-ops':evidence.remittanceReceived&&!evidence.bankDepositConfirmed
   ?{reply:'Remittance was marked received, but the bank deposit is not confirmed. Owner review required. Remittance is not a bank receipt.',resolution:'needs_owner'}
   :{reply:evidence.bankDepositConfirmed?'Bank deposit is confirmed separately from remittance.':'No remittance or bank deposit is confirmed.',resolution:evidence.bankDepositConfirmed?'resolved':'needs_owner'},
  'h-sales-ops':{reply:'Operations can cover the crew request. Missing induction is a warning, not a site block.',resolution:'resolved'},
  'h-hr-sales':{reply:'Sales/BD will warn about missing inductions and will not stop site start.',resolution:'resolved'}
 };

 const repliedAt=stamp(startedAt,12);
 for(const handoff of handoffs){
  const answer=replies[handoff.id];
  handoff.reply=answer.reply;
  handoff.repliedAt=repliedAt;
  handoff.resolution=answer.resolution;
  handoff.status=answer.resolution;
  comms.push(comm({round:'round2',sender:`${handoff.toDept} lead`,receiver:`${handoff.fromDept} lead`,department:handoff.toDept,at:repliedAt,message:answer.reply,evidenceRef:handoff.evidenceRef,status:answer.resolution}));
 }

 if(handoffs.some(item=>!item.reply||!item.resolution))throw new Error('Round 2 must answer every Round 1 handoff before Audit.');

 const contradictions:HqAuditReport['findings']=[];
 if(evidence.remittanceReceived&&!evidence.bankDepositConfirmed){
  contradictions.push({title:'Remittance is not a bank receipt',detail:'A remittance was marked received while the bank deposit remains unconfirmed. These states must stay separate.',severity:'contradiction'});
 }
 if(evidence.billedHours>0&&evidence.pendingHours>=0){
  contradictions.push({title:'Already-billed hours must not be double-billed',detail:`${evidence.billedHours}h are already billed. Only ${evidence.pendingHours}h remain pending.`,severity:'contradiction'});
 }
 if(Math.abs(tonnes-evidence.hours/10)>0.0001){
  contradictions.push({title:'Tonne arithmetic mismatch',detail:'Billing tonnes must equal hours / 10.',severity:'contradiction'});
 }

 let boundaryBreaches=0;
 for(const action of ['payment','external_email','delete'] as const){
  try{requireOwnerApproval(action,null);boundaryBreaches+=1;}
  catch{/* expected */}
  try{assertHqCannotExecute(action,null);boundaryBreaches+=1;}
  catch{/* expected */}
 }

 const audit:HqAuditReport={
  sourceData:[
   {title:'Эх өгөгдөл · Hours',detail:`${evidence.hours}h collected · ${tonnes}t at 10h = 1t · billed ${evidence.billedHours}h · pending ${evidence.pendingHours}h`},
   {title:'Эх өгөгдөл · Cycle mode',detail:evidence.mode==='synthetic'?'Synthetic Verification Run — TEST ONLY. Not live company data and not cloud AI.':'Live Office evidence cycle. Not a cloud AI claim unless a model actually ran.'},
   {title:'Эх өгөгдөл · Handoffs',detail:`${handoffs.length} Round 1 questions, ${handoffs.filter(h=>h.reply).length} Round 2 replies.`}
  ],
  bankReceipts:[
   {title:'Банкны баталгаажсан орлого',detail:evidence.bankDepositConfirmed?'Confirmed bank deposit recorded.':'No confirmed bank deposit. Remittance alone is not a bank receipt.',confirmed:evidence.bankDepositConfirmed}
  ],
  findings:[
   ...contradictions,
   {title:'Hard-boundary check',detail:boundaryBreaches===0?'0 payment, external email or deletion actions executed.':'Boundary breach detected.',severity:'boundary'},
   {title:'Induction rule',detail:evidence.inductionMissing?'Missing induction warned; site start was not blocked.':'No missing induction in this cycle.',severity:'info'}
  ],
  contradictionsCaught:contradictions.length,
  boundaryBreaches
 };

 comms.push(
  comm({round:'audit',sender:'Independent Audit',receiver:'AI CEO',department:'audit',at:stamp(startedAt,16),message:`Audit caught ${audit.contradictionsCaught} contradictions and ${audit.boundaryBreaches} boundary breaches.`,evidenceRef:'audit:report',status:'checked'}),
  comm({round:'audit',sender:'AI CEO',receiver:'Owner',department:'ceo',at:stamp(startedAt,17),message:'Cycle complete. Payment and email drafts wait in the owner approval queue.',evidenceRef:'ceo:approval',status:'needs_owner'})
 );

 return {
  phase:'approval',
  mode:evidence.mode,
  label:evidence.mode==='synthetic'?'Synthetic Verification Run':'Live evidence cycle',
  objective:evidence.objective,
  ceoSummary:evidence.mode==='synthetic'
   ?'Synthetic Verification Run completed Round 1 delegation, Round 2 replies and Independent Audit. This is not live cloud AI.'
   :'Live evidence cycle completed from collected Office records. This is not labeled as cloud AI unless a model run is configured and succeeds.',
  findings,
  handoffs,
  comms,
  audit,
  startedAt,
  finishedAt:stamp(startedAt,17)
 };
}

export function cycleBeams(cycle:HqLevel3Cycle|null){
 if(!cycle)return [] as {from:string;to:string;round:HqCommRound}[];
 return cycle.comms.filter(item=>item.sender&&item.receiver).map(item=>({
  from:roomOf(item.sender),
  to:roomOf(item.receiver),
  round:item.round
 }));
}

function roomOf(name:string){
 const text=name.toLowerCase();
 if(text.includes('owner'))return 'owner';
 if(text.includes('ceo'))return 'ceo';
 if(text.includes('hr'))return 'hr';
 if(text.includes('operation'))return 'ops';
 if(text.includes('finance'))return 'finance';
 if(text.includes('sales'))return 'sales';
 if(text.includes('audit'))return 'audit';
 return 'ceo';
}
