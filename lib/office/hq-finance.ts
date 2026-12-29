import {invoiceState,type InvoiceEvent} from './invoice-events';
import {isUnpaidWorkerInvoice} from './hq-types';
import {isBaselineArchivedSnapshot,isBaselineArchivedWorkerInvoice,isBaselineException} from './invoice-baseline';
import type {InvoiceSnapshot} from './invoice-snapshot';

export type WorkerInvoiceLike={
 id?:unknown;
 worker_id?:unknown;
 invoice_number?:unknown;
 status?:unknown;
 payment_status?:unknown;
 period_start?:unknown;
 period_end?:unknown;
 paid_at?:unknown;
 submitted_at?:unknown;
 created_at?:unknown;
 updated_at?:unknown;
 total?:unknown;
};

export function workerInvoiceUnpaid(row:WorkerInvoiceLike){
 return isUnpaidWorkerInvoice({
  status:row.status==null?'':String(row.status),
  payment_status:row.payment_status==null?'':String(row.payment_status),
  paid_at:row.paid_at?String(row.paid_at):null
 });
}

export function classifyWorkerInvoice(row:WorkerInvoiceLike,today:string,occasional:boolean){
 void today;
 if(isBaselineArchivedWorkerInvoice(row))return 'archived' as const;
 if(!workerInvoiceUnpaid(row)&&!isBaselineException(row.invoice_number?String(row.invoice_number):''))return 'settled' as const;
 if(!workerInvoiceUnpaid(row))return 'settled' as const;
 return occasional?'one-off' as const:'unpaid' as const;
}

export function classifySnapshotInvoice(doc:InvoiceSnapshot['documents'][number],digest:string,events:InvoiceEvent[],today:string){
 void today;
 if(doc.recordType!=='invoice'||doc.duplicateOf)return 'ignored' as const;
 if(isBaselineArchivedSnapshot(doc))return 'archived' as const;
 const state=invoiceState(doc,digest,events);
 if(state.status==='Paid'||state.status==='Archived')return 'settled' as const;
 return 'review' as const;
}
