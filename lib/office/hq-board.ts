import type {HqApproval,HqProtectedAction} from './hq-rules';
import type {HqDepartmentId} from './hq-org';
import type {HqLevel3Cycle} from './hq-cycle';
import type {HqAiMode,HqCostCaps,HqCostUsage} from './hq-cost';

export type HqAiStatus='ready_cloud'|'waiting_mac'|'needs_configuration'|'direct_collect_only';

export type HqCapability={
 cloudAi:boolean;
 macAssistant:boolean;
 hostedMail:boolean;
 status:HqAiStatus;
 missing:string[];
 note:string;
 aiMode:HqAiMode;
 caps:HqCostCaps;
 usage:HqCostUsage;
};

export type HqCommandTarget='all'|'finance'|'ops'|'hr'|'sales';
export type HqCommandUrgency='normal'|'urgent';
export type HqTaskStatus='queued'|'in_progress'|'needs_owner'|'done'|'failed';
export type HqWorkStatus='open'|'waiting'|'done'|'blocked';
export type HqDecisionStatus='pending'|'approved'|'rejected'|'withdrawn';

export type HqOwnerTask={
 id:string;
 text:string;
 urgency:HqCommandUrgency;
 department:HqCommandTarget;
 status:HqTaskStatus;
 result:string|null;
 ownerReply:string|null;
 requestId:string|null;
 createdAt:string;
 updatedAt:string;
 claimedAt:string|null;
};

export type HqPublishedWork={
 id:string;
 department:HqDepartmentId|'ceo'|'audit'|'archive';
 title:string;
 detail:string;
 status:HqWorkStatus;
 sourceRef:string;
 at:string;
 updatedAt:string;
};

export type HqOwnerDecision={
 id:string;
 title:string;
 detail:string;
 action:HqProtectedAction|'review';
 target:string;
 status:HqDecisionStatus;
 requestedAt:string;
 decidedAt:string|null;
 decidedBy:string|null;
};

export type HqCommEntry={
 id:string;
 department:HqDepartmentId|'ceo'|'audit';
 sender:string;
 receiver:string;
 message:string;
 at:string;
};

export type HqAuditFinding={
 id:string;
 title:string;
 detail:string;
 severity:'info'|'contradiction'|'gap';
 at:string;
 resolved:boolean;
};

export type HqHandoffRecord={
 id:string;
 from:HqDepartmentId|'ceo'|'audit';
 to:HqDepartmentId|'ceo'|'audit'|'archive'|'owner';
 item:string;
 verified:boolean;
 createdAt:string;
};

export type HqBoard={
 version:2;
 updatedAt:string;
 capability:HqCapability;
 tasks:HqOwnerTask[];
 work:HqPublishedWork[];
 decisions:HqOwnerDecision[];
 comms:HqCommEntry[];
 audit:HqAuditFinding[];
 handoffs:HqHandoffRecord[];
 paired:boolean;
 synthetic:false;
 cycle:null;
 objectives:never[];
 plans:never[];
 approvals:HqOwnerDecision[];
};

export type HqLegacyBoard={
 version?:number;
 synthetic?:boolean;
 objectives?:{id:string;text:string;createdAt:string;status?:string;urgency?:HqCommandUrgency;department?:HqCommandTarget}[];
 approvals?:HqApproval[];
};

export function emptyHqBoard(capability:HqCapability,now=new Date().toISOString()):HqBoard{
 return {version:2,updatedAt:now,capability,tasks:[],work:[],decisions:[],comms:[],audit:[],handoffs:[],paired:false,synthetic:false,cycle:null,objectives:[],plans:[],approvals:[]};
}

export function pendingDecisions(board:HqBoard){
 return board.decisions.filter(item=>item.status==='pending');
}

const DEPARTMENT_LABEL:Record<string,string>={all:'AI CEO',ceo:'CEO',hr:'Хүний нөөц',ops:'Үйл ажиллагаа',finance:'Санхүү',sales:'Борлуулалт',audit:'Аудит',archive:'Архив'};

export function departmentLabel(id:string){
 return DEPARTMENT_LABEL[id]??id;
}

export function hqCeoListedItems(board:HqBoard){
 const pending=[
  ...pendingDecisions(board).map(item=>({id:item.id,kind:'decision' as const,title:item.title,detail:item.detail})),
  ...board.tasks.filter(item=>item.status==='needs_owner').map(item=>({id:item.id,kind:'task' as const,title:item.text,detail:item.result||taskStatusLabel(item.status)}))
 ];
 const active=[
  ...board.tasks.filter(item=>item.status==='queued'||item.status==='in_progress'||item.status==='failed').map(item=>({id:item.id,title:item.text,detail:item.result||taskStatusLabel(item.status),ownerReply:(item.status==='queued'||item.status==='in_progress')&&item.ownerReply?item.ownerReply:null,status:item.status,department:departmentLabel(item.department)})),
  ...board.work.filter(item=>item.status==='open'||item.status==='waiting'||item.status==='blocked').map(item=>({id:item.id,title:item.title,detail:item.detail,status:item.status,department:departmentLabel(item.department)}))
 ];
 const done=[
  ...board.tasks.filter(item=>item.status==='done').map(item=>({id:item.id,title:item.text,detail:item.result||'Дууссан',department:departmentLabel(item.department)})),
  ...board.work.filter(item=>item.status==='done').slice(0,8).map(item=>({id:item.id,title:item.title,detail:item.detail,department:departmentLabel(item.department)}))
 ];
 return {pending,active,done,count:pending.length+active.length+done.length};
}

export function isHqTimestamp(value:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value))return false;
 return Number.isFinite(Date.parse(value));
}

export function taskStatusLabel(status:HqTaskStatus){
 if(status==='queued')return 'Дараалалд';
 if(status==='in_progress')return 'Хийгдэж байна';
 if(status==='needs_owner')return 'Эзэмшигчийн шийдвэр хэрэгтэй';
 if(status==='done')return 'Болсон';
 return 'Амжилтгүй';
}

export function liveBoardFromLegacy(raw:HqLegacyBoard|null|undefined,capability:HqCapability,now=new Date().toISOString()):HqBoard{
 const board=emptyHqBoard(capability,now);
 if(!raw||raw.synthetic)return board;
 for(const item of raw.objectives??[]){
  if(!item?.id||!item.text)continue;
  board.tasks.push({
   id:item.id,
   text:item.text,
   urgency:item.urgency??'normal',
   department:item.department??'all',
   status:item.status==='error'?'failed':'queued',
   result:null,
   ownerReply:null,
   requestId:null,
   createdAt:item.createdAt||now,
   updatedAt:now,
   claimedAt:null
  });
 }
 for(const item of raw.approvals??[]){
  if(!item?.id||item.target?.startsWith('SYN-')||item.target==='live-pay-draft'||item.target==='live-mail-draft')continue;
  board.decisions.push({
   id:item.id,
   title:item.summary,
   detail:item.summary,
   action:item.action,
   target:item.target,
   status:item.status,
   requestedAt:item.requestedAt,
   decidedAt:item.decidedAt,
   decidedBy:item.decidedBy
  });
 }
 board.approvals=board.decisions;
 return board;
}

export function findDecision(board:HqBoard,id:string){
 return board.decisions.find(item=>item.id===id)??null;
}

export function findApproval(board:{approvals:HqApproval[]},id:string){
 return board.approvals.find(item=>item.id===id)??null;
}

export function requestApproval(board:{approvals:HqApproval[];updatedAt:string},action:HqProtectedAction,target:string,summary:string,now=new Date().toISOString()){
 const approval:HqApproval={id:crypto.randomUUID(),action,target,summary,status:'pending',requestedAt:now,decidedAt:null,decidedBy:null};
 return {...board,updatedAt:now,approvals:[approval,...board.approvals]};
}

export function decideApproval(board:{approvals:HqApproval[];updatedAt:string},id:string,decision:'approved'|'rejected',ownerId:string,now=new Date().toISOString()){
 return {...board,updatedAt:now,approvals:board.approvals.map(item=>item.id===id?{...item,status:decision,decidedAt:now,decidedBy:ownerId}:item)};
}

export function decideOwnerDecision(board:HqBoard,id:string,decision:'approved'|'rejected',ownerId:string,now=new Date().toISOString()):HqBoard{
 const decisions=board.decisions.map(item=>item.id===id?{...item,status:decision,decidedAt:now,decidedBy:ownerId}:item);
 return {...board,updatedAt:now,decisions,approvals:decisions};
}

export type {HqLevel3Cycle};
