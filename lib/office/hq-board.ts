import type {HqApproval,HqProtectedAction} from './hq-rules';
import type {HqDepartmentId} from './hq-org';

export type HqAiStatus='ready_cloud'|'waiting_mac'|'needs_configuration'|'direct_collect_only';

export type HqCapability={
 cloudAi:boolean;
 macAssistant:boolean;
 hostedMail:boolean;
 status:HqAiStatus;
 missing:string[];
 note:string;
};

export type HqObjective={
 id:string;
 text:string;
 createdAt:string;
 status:'collected'|'queued'|'planned'|'needs_configuration'|'error';
 assistantTaskId:string|null;
};

export type HqPlan={
 id:string;
 objectiveId:string;
 source:'model'|'none';
 model:string|null;
 createdAt:string;
 summary:string;
 priorities:string[];
 delegations:{department:HqDepartmentId;task:string;evidence:string}[];
 conflicts:string[];
 decisionsNeeded:string[];
 coverage:string;
};

export type HqTask={
 id:string;
 department:HqDepartmentId|'ceo'|'audit';
 title:string;
 stage:'collect'|'prepare'|'verify'|'handoff'|'waiting_approval'|'blocked';
 status:'open'|'done'|'blocked';
 evidence:string;
 createdAt:string;
};

export type HqHandoffRecord={
 id:string;
 from:HqDepartmentId|'ceo'|'audit';
 to:HqDepartmentId|'ceo'|'audit'|'archive'|'owner';
 item:string;
 verified:boolean;
 createdAt:string;
};

export type HqDecision={
 id:string;
 title:string;
 detail:string;
 createdAt:string;
 ownerRequired:boolean;
};

export type HqBoard={
 version:1;
 updatedAt:string;
 capability:HqCapability;
 objectives:HqObjective[];
 plans:HqPlan[];
 tasks:HqTask[];
 handoffs:HqHandoffRecord[];
 decisions:HqDecision[];
 approvals:HqApproval[];
};

export function emptyHqBoard(capability:HqCapability,now=new Date().toISOString()):HqBoard{
 return {version:1,updatedAt:now,capability,objectives:[],plans:[],tasks:[],handoffs:[],decisions:[],approvals:[]};
}

export function pendingApprovals(board:HqBoard){
 return board.approvals.filter(item=>item.status==='pending');
}

export function findApproval(board:HqBoard,id:string){
 return board.approvals.find(item=>item.id===id)??null;
}

export function requestApproval(board:HqBoard,action:HqProtectedAction,target:string,summary:string,now=new Date().toISOString()):HqBoard{
 const approval:HqApproval={id:crypto.randomUUID(),action,target,summary,status:'pending',requestedAt:now,decidedAt:null,decidedBy:null};
 return {...board,updatedAt:now,approvals:[approval,...board.approvals]};
}

export function decideApproval(board:HqBoard,id:string,decision:'approved'|'rejected',ownerId:string,now=new Date().toISOString()):HqBoard{
 return {
  ...board,
  updatedAt:now,
  approvals:board.approvals.map(item=>item.id===id?{...item,status:decision,decidedAt:now,decidedBy:ownerId}:item)
 };
}
