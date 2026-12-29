import {addIsoDays} from '../operations/dates';
import {invoicePeriod} from './reconciliation';
import {invoiceState,type InvoiceEvent} from './invoice-events';
import {latestPayday,payrunPeriod} from './payrun';
import {isUnpaidWorkerInvoice} from './hq-types';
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

export function financeCurrentWindow(today:string){
 const latest=latestPayday(today);
 const previous=addIsoDays(latest,-14);
 const current=payrunPeriod(latest);
 const prior=payrunPeriod(previous);
 return {from:prior?.from??current?.from??today,to:current?.to??today};
}

export function isHistoricalPeriod(periodEnd:string|null|undefined,today:string){
 if(!periodEnd||!/^\d{4}-\d{2}-\d{2}$/.test(periodEnd))return false;
 return periodEnd<financeCurrentWindow(today).from;
}

export function workerInvoiceUnpaid(row:WorkerInvoiceLike){
 return isUnpaidWorkerInvoice({
  status:row.status==null?'':String(row.status),
  payment_status:row.payment_status==null?'':String(row.payment_status),
  paid_at:row.paid_at?String(row.paid_at):null
 });
}

export function classifyWorkerInvoice(row:WorkerInvoiceLike,today:string,occasional:boolean){
 if(!workerInvoiceUnpaid(row))return 'settled' as const;
 const end=row.period_end?String(row.period_end):'';
 if(isHistoricalPeriod(end,today))return 'historical' as const;
 return occasional?'one-off' as const:'unpaid' as const;
}

export function classifySnapshotInvoice(doc:InvoiceSnapshot['documents'][number],digest:string,events:InvoiceEvent[],today:string){
 if(doc.recordType!=='invoice'||doc.duplicateOf)return 'ignored' as const;
 const state=invoiceState(doc,digest,events);
 if(state.status==='Paid'||state.status==='Archived')return 'settled' as const;
 const period=invoicePeriod(doc.workPeriod);
 if(period&&isHistoricalPeriod(period.to,today))return 'historical' as const;
 return 'review' as const;
}

export const HISTORICAL_SETTLEMENT_NOTE='Owner marked Paid: historical settlement confirmed by owner. No separate bank transfer amount was entered.';
