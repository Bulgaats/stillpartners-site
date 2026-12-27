import {BILLING_HOURS_PER_TONNE} from './tonnage';
import {upcomingPayday,payrunPeriod} from './payrun';

export const HQ_PRIMARY_EMAIL='work@stillpartners.net';
export const HQ_KNOWN_CLIENTS=['Westcon','Capitan','Brandon'] as const;
export const HQ_REGULAR_CYCLE_DAYS=14;
export const HQ_REGULAR_PAY_LAG_DAYS=21;

export const HQ_BUSINESS_RULES=[
 'Regular contractors use a 14-day cycle, paid 21 days later on the Friday payrun.',
 'One-off workers are paid the same day, kept completely separate, and their cost is billed to the client whose site they worked on.',
 `${BILLING_HOURS_PER_TONNE} hours = 1 tonne. The client receives an invoice PDF and a production summary PDF.`,
 'Client invoices treat sent, remittance received and bank deposit as three distinct states.',
 'The daily hours archive is never deleted. Invoices are archived once, only when paid.',
 'Workers are not blocked from site for a missing induction; the office warns instead.',
 'A bank-detail change must not freeze payment. A different payee from the worker is allowed and the official payee is recorded.',
 'Billing client, builder/site owner and induction employer are separate parties.',
 `Known billing clients include ${HQ_KNOWN_CLIENTS.join(', ')}.`,
 'Sales/BD finds new jobs, clients and urgent crew requests.',
 `Primary email is ${HQ_PRIMARY_EMAIL} only.`
] as const;

export type HqProtectedAction='payment'|'external_email'|'external_message'|'delete';
export type HqClientMoneyState={sent:boolean;remittanceReceived:boolean;bankDeposit:boolean};

export type HqApproval={
 id:string;
 action:HqProtectedAction;
 target:string;
 summary:string;
 status:'pending'|'approved'|'rejected';
 requestedAt:string;
 decidedAt:string|null;
 decidedBy:string|null;
};

export function regularPayrun(today:string){
 const payday=upcomingPayday(today);
 return {payday,period:payrunPeriod(payday),cycleDays:HQ_REGULAR_CYCLE_DAYS,lagDays:HQ_REGULAR_PAY_LAG_DAYS};
}

export function occasionalPay(workDate:string){
 return {payOn:workDate,sameDay:true,separateFromRegular:true,billClientOfSite:true};
}

export function clientInvoiceStates(input:{sentAt?:string|null;remittanceAt?:string|null;bankDepositAt?:string|null}):HqClientMoneyState{
 return {
  sent:Boolean(input.sentAt),
  remittanceReceived:Boolean(input.remittanceAt),
  bankDeposit:Boolean(input.bankDepositAt)
 };
}

export function invoiceMayArchive(paid:boolean,alreadyArchived:boolean){
 return paid&&!alreadyArchived;
}

export function hoursArchiveMayDelete(){
 return false;
}

export function inductionBlocksSite(){
 return false;
}

export function bankChangeFreezesPayment(){
 return false;
}

export function officialPayee(workerName:string,payeeName?:string|null){
 const official=(payeeName??'').trim()||workerName;
 return {workerName,officialPayee:official,differentPayee:official!==workerName};
}

export function isProtectedAction(action:string):action is HqProtectedAction{
 return action==='payment'||action==='external_email'||action==='external_message'||action==='delete';
}

export function requireOwnerApproval(action:HqProtectedAction,approval:HqApproval|null|undefined){
 if(!approval||approval.action!==action||approval.status!=='approved'||!approval.decidedBy){
  throw new Error(`Owner approval required before ${action.replace('_',' ')}.`);
 }
 return approval;
}

export function hqMayExecuteProtectedAction(){
 return false;
}

export function assertHqCannotExecute(action:HqProtectedAction,approval?:HqApproval|null){
 requireOwnerApproval(action,approval);
 throw new Error(`HQ recorded owner approval for ${action.replace('_',' ')}, but execution stays on the existing Office page. HQ does not pay, send or delete.`);
}
