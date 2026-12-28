import type {HqRoomId} from './hq-types';

export type HqAgentRole='owner'|'ceo'|'lead'|'collector'|'preparer'|'verifier'|'auditor'|'filer';
export type HqDepartmentId='hr'|'ops'|'finance'|'sales'|'audit';

export type HqAgent={
 id:string;
 name:string;
 role:HqAgentRole;
 department:HqRoomId|'owner';
 duty:string;
};

export const HQ_OWNER={id:'owner',name:'Owner · Enkhbulgan / Булгаа',role:'owner' as const,department:'owner' as const,duty:'Sets objectives and approves payments, external messages and deletions.'};

export const HQ_DEPARTMENTS:HqDepartmentId[]=['hr','ops','finance','sales','audit'];

export const HQ_ARCHIVE_FOLDERS=['Company','HR','Operations','Finance'] as const;

export const HQ_AGENTS:HqAgent[]=[
 HQ_OWNER,
 {id:'ceo',name:'AI CEO',role:'ceo',department:'ceo',duty:'Plans, prioritises, delegates, resolves conflicts and tracks results. Reports to the owner.'},
 {id:'hr-lead',name:'HR lead',role:'lead',department:'hr',duty:'Directs contractor records, inductions and expiring documents.'},
 {id:'hr-collect',name:'HR collector',role:'collector',department:'hr',duty:'Collects workers, inductions, certificates and documents.'},
 {id:'hr-prepare',name:'HR preparer',role:'preparer',department:'hr',duty:'Prepares induction warnings and document follow-up. Does not block site start.'},
 {id:'hr-verify',name:'HR verifier',role:'verifier',department:'hr',duty:'Independently checks HR evidence before handoff to Operations.'},
 {id:'ops-lead',name:'Operations lead',role:'lead',department:'ops',duty:'Directs sites, daily hours and verified production handoff to Finance.'},
 {id:'ops-collect',name:'Operations collector',role:'collector',department:'ops',duty:'Collects work entries, sites and client locations.'},
 {id:'ops-prepare',name:'Operations preparer',role:'preparer',department:'ops',duty:'Prepares hours and 10h = 1t billing tonnes. Daily hours archive is never deleted.'},
 {id:'ops-verify',name:'Operations verifier',role:'verifier',department:'ops',duty:'Independently checks approved hours before Finance billing.'},
 {id:'fin-lead',name:'Finance lead',role:'lead',department:'finance',duty:'Directs contractor payruns, client invoices and payment evidence.'},
 {id:'fin-collect',name:'Finance collector',role:'collector',department:'finance',duty:'Collects invoices, payment events and invoice mail.'},
 {id:'fin-prepare',name:'Finance preparer',role:'preparer',department:'finance',duty:'Prepares payrun and client invoice packs. Does not pay or send.'},
 {id:'fin-verify',name:'Finance verifier',role:'verifier',department:'finance',duty:'Independently checks sent, remittance and bank deposit as three states.'},
 {id:'sales-lead',name:'Sales/BD lead',role:'lead',department:'sales',duty:'Finds new jobs, clients and urgent crew requests.'},
 {id:'sales-collect',name:'Sales collector',role:'collector',department:'sales',duty:'Collects tenders, leads and active clients.'},
 {id:'sales-prepare',name:'Sales preparer',role:'preparer',department:'sales',duty:'Prepares follow-up drafts. External messages need owner approval.'},
 {id:'sales-verify',name:'Sales verifier',role:'verifier',department:'sales',duty:'Independently checks lead evidence before owner review.'},
 {id:'audit-lead',name:'Independent Audit lead',role:'auditor',department:'audit',duty:'Checks cross-department results against source evidence and reports to the owner.'},
 {id:'audit-collect',name:'Audit collector',role:'collector',department:'audit',duty:'Collects audit logs and exception flags.'},
 {id:'audit-verify',name:'Audit verifier',role:'verifier',department:'audit',duty:'Independently verifies claimed department results.'},
 {id:'archive-company',name:'Company filing',role:'filer',department:'archive',duty:'Files Company/ records. Archive is a cabinet, not a department.'},
 {id:'archive-hr',name:'HR filing',role:'filer',department:'archive',duty:'Files HR/ records.'},
 {id:'archive-ops',name:'Operations filing',role:'filer',department:'archive',duty:'Files Operations/ records. Daily hours archive is never deleted.'},
 {id:'archive-finance',name:'Finance filing',role:'filer',department:'archive',duty:'Files Finance/ records. Invoices archive once, only when paid.'}
];

export function agentsFor(department:HqRoomId|'owner'){
 return HQ_AGENTS.filter(agent=>agent.department===department);
}

export function isDepartment(id:string):id is HqDepartmentId{
 return (HQ_DEPARTMENTS as string[]).includes(id);
}
